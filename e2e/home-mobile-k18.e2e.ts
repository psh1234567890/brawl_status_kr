import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { getBrawlerBrowserMessages } from "../src/i18n/brawlerBrowserMessages";
import { getComponentMessages } from "../src/i18n/componentMessages";
import { locales, localizedHref } from "../src/i18n/config";
import { getMessages } from "../src/i18n/messages";
import { getComparisonMessages } from "../src/i18n/playerComparisonMessages";
import { mockCommunityRegression, playerName, playerTag } from "./fixtures/community-regression";

const ko = getMessages("ko").home;
const alternateTag = "QQQQ999";
const alternateName = "두 번째 테스트 플레이어";
const clubName = "모바일 줄바꿈 확인용으로 길게 만든 합성 클럽 이름";
const widths = [[320, 568], [360, 780], [390, 844], [412, 915]] as const;

async function mockSearch(context: BrowserContext, baseURL: string, seedHistory = true, locale: typeof locales[number] = "ko") {
  await mockCommunityRegression(context, baseURL, locale);
  if (seedHistory) {
    await context.addInitScript(({ favorite, recent }) => {
      if (!localStorage.getItem("favoriteTags")) localStorage.setItem("favoriteTags", JSON.stringify([favorite]));
      if (!localStorage.getItem("recentTags")) localStorage.setItem("recentTags", JSON.stringify([recent]));
    }, { favorite: playerTag, recent: alternateTag });
  }
  const now = Date.now();
  const requestedTags: string[] = [];
  await context.route("**/api/events", route => route.fulfill({ json: {
    active: [{ slotId: 10, mapId: 15000010, mode: "brawlBall", map: "Triple Dribble",
      startTime: new Date(now - 60_000).toISOString(), endTime: new Date(now + 30 * 60_000).toISOString() }],
    upcoming: [], fetchedAt: new Date().toISOString(),
  } }));
  await context.route(/\/api\/player\?tag=/, route => {
    const tag = new URL(route.request().url()).searchParams.get("tag")!;
    requestedTags.push(tag);
    return route.fulfill({ json: {
      tag: "#" + tag, name: tag === alternateTag ? alternateName : playerName, club: { name: clubName },
      trophies: tag === alternateTag ? 9200 : 12345, highestTrophies: 13500, expLevel: 50,
      "3vs3Victories": 100, soloVictories: 20, duoVictories: 5, icon: { id: 28000000 }, brawlers: [],
    } });
  });
  return requestedTags;
}

async function firstScreen(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  const input = page.getByRole("textbox", { name: ko.playerTag, exact: true });
  await expect(input).toBeVisible();
  const footer = page.getByRole("navigation", { name: ko.mobileNav, exact: true });
  const boundary = (await footer.boundingBox())!.y;
  expect((await input.boundingBox())!.y + (await input.boundingBox())!.height).toBeLessThanOrEqual(boundary);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  return boundary;
}

test("the tag field, player name, trophies and recent win rate fit above mobile navigation", async ({ page, context, baseURL }) => {
  await mockSearch(context, baseURL!);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/?tag=" + playerTag);
  const profile = page.getByRole("region", { name: "프로필 아이콘", exact: true });
  const name = profile.getByRole("heading", { name: playerName, exact: true });
  const trophies = profile.getByText("현재 트로피", { exact: true }).locator("..");
  const rate = profile.getByText("최근 전투 승률", { exact: true }).locator("..");
  await expect(name).toBeVisible();
  await expect(trophies).toContainText("12,345");
  await expect(rate).toContainText("100%");
  await expect(profile.getByText(clubName, { exact: false })).toBeVisible();
  for (const [width, height] of widths) {
    const boundary = await firstScreen(page, width, height);
    for (const item of [name, trophies, rate]) {
      const box = (await item.boundingBox())!;
      expect(box.y + box.height, "core profile content at " + width + "px").toBeLessThanOrEqual(boundary);
    }
    if (width === 320) {
      await page.screenshot({ path: test.info().outputPath("k18-320-player.png"), animations: "disabled" });
    }
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.getByRole("navigation", { name: ko.mobileNav, exact: true })).toBeHidden();
  await expect(profile.getByRole("heading", { name: "프로필 통계", exact: true })).toBeVisible();
});

test("native paste and keyboard submit support repeat search, tag switching, favorites and Back", async ({ page, context, baseURL }) => {
  const requested = await mockSearch(context, baseURL!);
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(baseURL!).origin });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  const tag = page.getByRole("textbox", { name: ko.playerTag, exact: true });
  const list = page.getByRole("region", { name: ko.recentSearches, exact: true });
  await expect(tag).toHaveAttribute("enterkeyhint", "search");
  await page.evaluate(value => navigator.clipboard.writeText(value), "#" + playerTag.toLowerCase());
  await tag.focus();
  await tag.press("Control+v");
  await expect(tag).toHaveValue("#" + playerTag.toLowerCase());
  await tag.press("Enter");
  await expect(page.getByRole("heading", { name: playerName, exact: true })).toBeVisible();
  await expect.poll(() => requested.length).toBe(1);
  await tag.press("Enter");
  await expect.poll(() => requested.length).toBe(2);
  await expect(page.getByRole("heading", { name: playerName, exact: true })).toBeVisible();
  await list.getByRole("button", { name: new RegExp(alternateTag) }).click();
  await expect(page.getByRole("heading", { name: alternateName, exact: true })).toBeVisible();
  await expect(page).toHaveURL(new RegExp("[?]tag=" + alternateTag + "$"));
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByRole("button", { name: "저장됨", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("region", { name: ko.favorites, exact: true }).getByRole("button", { name: new RegExp(alternateTag) })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: playerName, exact: true })).toBeVisible();
  await page.goBack();
  await expect(tag).toHaveValue("");
  await expect(page.getByRole("heading", { name: playerName, exact: true })).toHaveCount(0);
  expect(requested.slice(0, 3)).toEqual([playerTag, playerTag, alternateTag]);
});

test("comparison remains submittable above a simulated keyboard and shows signed trophy differences", async ({ page, context, baseURL }) => {
  await mockSearch(context, baseURL!);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/compare");
  const copy = getComparisonMessages("ko");
  const first = page.getByRole("textbox", { name: copy.first, exact: true });
  const second = page.getByRole("textbox", { name: copy.second, exact: true });
  const submit = page.getByRole("button", { name: copy.action, exact: true });
  await first.fill(playerTag);
  await second.fill(alternateTag);
  await second.focus();
  await page.setViewportSize({ width: 320, height: 318 });
  await expect(page.locator('form [data-keyboard="open"]')).toBeVisible();
  await expect(submit).toBeInViewport({ ratio: 1 });
  await submit.click();
  await expect(page).toHaveURL(new RegExp("/compare[?]a=" + playerTag + "&b=" + alternateTag + "$"));
  await page.setViewportSize({ width: 320, height: 568 });
  const stats = page.getByRole("region", { name: copy.stats, exact: true });
  await expect(stats.getByText("+3,145", { exact: true })).toBeVisible();
  await expect(stats.getByText("-3,145", { exact: true })).toBeVisible();
  await expect(page.locator("form [data-keyboard]")).toHaveCount(0);
});

test("maps retain short recommendations and red timing, with mobile navigation reserving its own height", async ({ page, context, baseURL }) => {
  await mockSearch(context, baseURL!);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  const homeNav = page.getByRole("navigation", { name: ko.mobileNav, exact: true });
  const map = page.getByTestId("current-maps").getByRole("link", { name: "브롤 볼 · 트리플 드리블 · 추천 브롤러 보기", exact: true });
  await expect(map).toBeVisible();
  await expect(map.locator("time")).toContainText("분");
  await expect(map.locator("time")).toHaveCSS("color", "rgb(185, 28, 28)");
  await expect(map).toHaveAttribute("href", "/meta?map=Triple+Dribble&gameMode=brawlBall");
  await expect(homeNav.getByRole("link")).toHaveCount(4);
  await expect(homeNav.getByRole("link", { name: ko.mobileHome, exact: true })).toHaveAttribute("aria-current", "page");
  const clip = homeNav.getByRole("link", { name: ko.mobileMeta, exact: true });
  expect((await clip.boundingBox())!.height).toBeGreaterThanOrEqual(52);
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await expect.poll(async () => homeNav.evaluate(nav => Math.ceil(nav.getBoundingClientRect().height) <= nav.parentElement!.getBoundingClientRect().height))
    .toBe(true);
  await clip.click();
  await expect(page).toHaveURL(/\/meta$/);
  await page.goBack();
  await expect(map).toBeVisible();
});

test("the battle list and detail use text and signed trophies for all three outcomes", async ({ page, context, baseURL }) => {
  await mockSearch(context, baseURL!);
  await context.route(/\/api\/player\/matches\?tag=/, route => route.fulfill({ json: {
    storageStatus: "saved",
    items: (["victory", "defeat", "draw"] as const).map((result, index) => ({
      battleTime: "20261226T05000" + index + ".000Z", event: { mode: "gemGrab", map: "Hard Rock Mine" },
      battle: { result, type: "normal", duration: 100, trophyChange: [8, -6, 0][index],
        teams: [[{ tag: "#" + playerTag, name: playerName, brawler: { id: 16000000, name: "SHELLY" } }], [
          { tag: "#" + alternateTag, name: alternateName, brawler: { id: 16000001, name: "COLT" } },
        ]] },
    })),
  } }));
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/?tag=" + playerTag);
  await page.getByRole("button", { name: ko.tabs.matches, exact: true }).click();
  const copy = getComponentMessages("ko").battleLog;
  const log = page.getByRole("region", { name: copy.title, exact: true });
  for (const [outcome, direction] of [[copy.victory, "+8"], [copy.defeat, "-6"], [copy.draw, "0"]]) {
    const entry = log.getByRole("button").filter({ hasText: direction + " " + copy.trophies });
    await expect(entry).toContainText(outcome);
    await entry.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(outcome, { exact: true })).toBeVisible();
    await expect(dialog.locator(":scope > header").getByText(direction + " " + copy.trophies, { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: getComponentMessages("ko").battleDetails.close }).click();
  }
});

test("catalog filters share a mobile row and the detail link remains a full touch target", async ({ page, context, baseURL }) => {
  await mockSearch(context, baseURL!, false);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/brawlers");
  const copy = getBrawlerBrowserMessages("ko");
  const input = page.getByRole("searchbox", { name: copy.searchAria, exact: true });
  const rarity = page.getByRole("combobox", { name: copy.rarityFilterAria, exact: true });
  const role = page.getByRole("combobox", { name: copy.classFilterAria, exact: true });
  await expect(input).toBeVisible();
  expect((await rarity.boundingBox())!.y).toBeCloseTo((await role.boundingBox())!.y, 0);
  await input.fill("SHELLY");
  const shelly = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "쉘리", exact: true }) });
  const detail = shelly.getByRole("link");
  await expect(detail).toHaveAttribute("href", "/brawlers/16000000");
  expect((await detail.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("home search and navigation fit 320px in all ten locales", async ({ browser, baseURL }) => {
  test.setTimeout(60_000);
  for (const locale of locales) {
    const context = await browser.newContext({ baseURL, viewport: { width: 320, height: 568 } });
    try {
      await mockSearch(context, baseURL!, true, locale);
      const page = await context.newPage();
      await page.goto(localizedHref(locale, "/"));
      const copy = getMessages(locale).home;
      await expect(page.getByRole("textbox", { name: copy.playerTag, exact: true })).toBeVisible();
      const bottom = page.getByRole("navigation", { name: copy.mobileNav, exact: true });
      await expect(bottom.getByRole("link")).toHaveCount(4);
      await expect(page.getByRole("region", { name: copy.recentSearches, exact: true }).getByRole("button")).toBeVisible();
      await expect(bottom.getByRole("link", { name: copy.mobileHome, exact: true })).toHaveAttribute("href", localizedHref(locale, "/"));
      expect(await page.evaluate(() => document.documentElement.scrollWidth), locale).toBeLessThanOrEqual(320);
    } finally {
      await context.close();
    }
  }
});
