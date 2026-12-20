import { pixel } from "./fixtures/pixel";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { accountDashboardMessages } from "../src/i18n/accountDashboardMessages";
import { localizedHref, locales } from "../src/i18n/config";
import { getComponentMessages } from "../src/i18n/componentMessages";
import { getMessages } from "../src/i18n/messages";
import { translateBrawlerName, translateMapName, translateModeName } from "../src/utils/brawlTranslations";

const tag = "9C82J8YPP";
const rivalTag = "2PY";
const longName = "W".repeat(30);
const longClub = "M".repeat(30);
const longMap = "Q".repeat(40);
// Player and club names hold at most 15 characters in the game.
const fullName = "가나다라마바사아자차카타파하거";
const wideName = "W".repeat(15);
const modeIcon = 'img[src*="/game-modes/"]';

test.beforeEach(async ({ context, page }) => {
  await context.addCookies([{ name: "brawl-locale", value: "ko", url: "http://localhost:3020" }]);
  await page.route("https://cdn.brawlify.com/**", route => route.fulfill({ contentType: "image/png", body: pixel }));
  await page.route("**/api/usage/event", route => route.fulfill({ status: 204 }));
  await page.route("**/api/events", route => route.fulfill({ json: { active: [], upcoming: [], fetchedAt: new Date().toISOString() } }));
});

for (const width of [360, 390, 1280]) {
  test(`long names wrap without being cut off at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await mockPlayer(page, { name: longName, club: longClub, map: longMap });
    await openBattles(page);

    await expectFullyVisible(page.getByRole("heading", { level: 1, name: longName }));
    await expectFullyVisible(page.getByText(longClub));

    const row = page.getByRole("button", { name: new RegExp(longMap) });
    await expectFullyVisible(row.getByText(longMap));
    await page.screenshot({ path: test.info().outputPath("battle-list.png") });
    await row.click();
    const dialog = page.getByRole("dialog");
    await expectFullyVisible(dialog.getByRole("heading", { level: 2 }));
    await expectFullyVisible(dialog.getByText(longMap));
    await expectFullyVisible(dialog.getByText(longName));
    await expectNoSidewaysScroll(page);
  });

  test(`comparison shows both long player names in full at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await mockPlayer(page, { name: longName });
    await page.goto(`/compare?a=${tag}&b=${rivalTag}`);
    for (const side of ["플레이어 A", "플레이어 B"]) {
      const card = page.getByRole("region", { name: side, exact: true });
      await expectFullyVisible(card.getByRole("heading", { name: longName }));
    }
    await expectNoCutOffText(page.locator("main"));
    await expectNoSidewaysScroll(page);
  });

  test(`account dashboard shows a long player name in full at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await mockAccount(page, longName);
    await page.goto("/account");
    const card = page.getByRole("article", { name: accountDashboardMessages.ko.myPlayer, exact: true });
    await expectFullyVisible(card.getByText(longName));
    await expectNoSidewaysScroll(page);
  });
}

for (const [locale, width] of [...locales.map(locale => [locale, 360] as const), ["ko", 390], ["ko", 1280]] as const) {
  test(`battle summary cells show their full text at ${width}px in ${locale}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await mockPlayer(page, { name: "E2E Player" });
    await page.goto(`${localizedHref(locale, "/")}?tag=${tag}`);
    await page.getByRole("button", { name: getMessages(locale).home.tabs.matches, exact: true }).click();
    const summary = page.getByRole("region", { name: getComponentMessages(locale).battleLog.title, exact: true });
    const texts = summary.locator("p");
    // One description plus a label, value, and detail in each of the three cells.
    await expect(texts).toHaveCount(10);
    if (locale === "ko") await expect(texts.filter({ hasText: "2대2 핫 존" })).toHaveCount(1);
    await summary.screenshot({ path: test.info().outputPath("battle-summary.png") });
    const [description, ...cellTexts] = await texts.all();
    await expectFullyVisible(description);
    for (const text of cellTexts) {
      await expectFullyVisible(text);
      await expectWholeWords(text);
    }
    await expectNoSidewaysScroll(page);
  });
}

for (const [locale, width] of [["ko", 360], ["de", 360], ["ko", 1280]] as const) {
  test(`battle, brawler and history details are not cut off at ${width}px in ${locale}`, async ({ page }) => {
    const tabs = getMessages(locale).home.tabs;
    await page.setViewportSize({ width, height: 844 });
    await mockPlayer(page, { name: fullName, club: fullName });
    await page.goto(`${localizedHref(locale, "/")}?tag=${tag}`);

    await page.getByRole("button", { name: tabs.matches, exact: true }).click();
    const battles = page.getByRole("region", { name: getComponentMessages(locale).battleLog.title, exact: true });
    await battles.getByRole("button").first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expectNoCutOffText(dialog);
    for (const trophies of await dialog.getByText(/^\d+ \S+$/).all()) await expectFullyVisible(trophies);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: tabs.brawlers, exact: true }).click();
    await page.locator("main").getByRole("button", { name: new RegExp(translateBrawlerName("SHELLY", locale)) }).first().click();
    await expect(dialog).toBeVisible();
    await expectNoCutOffText(dialog);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: tabs.history, exact: true }).click();
    const names = [translateModeName("hotZone2v2", locale), translateModeName("trioShowdown", locale),
      translateMapName("Belle's Rock", locale), translateMapName("Dont Turn Around", locale)];
    for (const name of names) await expectFullyVisible(page.locator("main span").getByText(name, { exact: true }).last());
    await expectNoSidewaysScroll(page);
  });
}

for (const width of [360, 1280]) {
  test(`rankings and club members show names in full at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route(/\/api\/rankings\?/, route => route.fulfill({ json: { items: [fullName, wideName].map((name, index) => ({
      rank: index + 1, tag: `#${tag}${index}`, name, trophies: 123456, icon: { id: 28000000 }, club: { name: fullName },
    })) } }));
    await page.route(/\/api\/club\?/, route => route.fulfill({ json: {
      club: { tag: "#CLUB", name: fullName, trophies: 2345678, requiredTrophies: 60000 },
      members: [fullName, wideName].map((name, index) => ({ tag: `#M${index}`, name, role: "member", trophies: 123456 })),
    } }));

    await page.goto("/rankings");
    for (const name of [fullName, wideName]) await expectFullyVisible(page.locator("main article p").filter({ hasText: name }).first());
    await expectNoCutOffText(page.locator("main"));
    await expectNoSidewaysScroll(page);

    await page.goto("/clubs");
    await page.locator("main input").fill("CLUB");
    await page.keyboard.press("Enter");
    await expectFullyVisible(page.locator("main article p").filter({ hasText: wideName }).first());
    await expectNoCutOffText(page.locator("main"));
    await expectNoSidewaysScroll(page);
  });
}

test("missing pages keep the right language and link back to player search", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  for (const [home, title] of [["/", "페이지를 찾을 수 없어요"], ["/en", "Page not found"], ["/ja", "ページが見つかりません"]]) {
    const response = await page.goto(home.replace(/\/$/, "") + "/missing-page-test");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading")).toHaveText(title);
    await expect(page.locator("main a")).toHaveAttribute("href", home);
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
  }
  expect(errors).toEqual([]);
});

test("Korean home and events show Counterlight in Korean and preserve recommendation keys", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route("**/api/events", route => route.fulfill({ json: {
    active: [{ slotId: 20, mapId: 15001362, mode: "searchAndDestroy", map: "Search & Destroy",
      startTime: new Date(Date.now() - 60_000).toISOString(), endTime: new Date(Date.now() + 600_000).toISOString() }],
    upcoming: [], fetchedAt: new Date().toISOString(),
  } }));
  for (const path of ["/", "/events"]) {
    await page.goto(path);
    const rotation = page.getByTestId("current-maps");
    const card = rotation.getByRole("link", { name: /카운터 라이트 · 수색과 파괴/ });
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute("href", "/meta?map=Search+%26+Destroy&gameMode=searchAndDestroy");
    await expect(rotation).not.toContainText(/searchAndDestroy|Search & Destroy/);
    await expect(page.getByRole("link", { name: "팬 콘텐츠 정책" })).toBeVisible();
    await expectNoSidewaysScroll(page);
  }
});

test("2v2 Hot Zone is shown in Korean while filters and links keep the API identifier", async ({ page }) => {
  await page.route("**/api/events", route => route.fulfill({ json: {
    active: [{ slotId: 2, mapId: 15000010, mode: "hotZone2v2", map: "Belle's Rock",
      startTime: new Date(Date.now() - 60_000).toISOString(), endTime: new Date(Date.now() + 600_000).toISOString() }],
    upcoming: [], fetchedAt: new Date().toISOString(),
  } }));
  await mockPlayer(page, { name: "E2E Player", map: "Belle's Rock" });
  await openBattles(page);

  const row = page.getByRole("button", { name: /2대2 핫 존 · 벨스 락/ });
  await expect(row).toBeVisible();
  const modeFilter = page.locator("select").filter({ has: page.locator('option[value="hotZone2v2"]') });
  await modeFilter.selectOption({ label: "2대2 핫 존" });
  await expect(modeFilter).toHaveValue("hotZone2v2");
  await expect(row).toBeVisible();
  await expect(page.getByText("hotZone2v2")).toHaveCount(0);

  await page.goto("/events");
  const event = page.getByTestId("current-maps").getByRole("link", { name: /2대2 핫 존 · 벨스 락/ });
  const href = new URL((await event.getAttribute("href"))!, "http://localhost:3020");
  expect(href.searchParams.get("gameMode")).toBe("hotZone2v2");
  expect(href.searchParams.get("map")).toBe("Belle's Rock");
});

for (const locale of locales.filter(locale => locale !== "ko")) {
  test(`2v2 Hot Zone and the best mode have a name in ${locale}`, async ({ page }) => {
    const name = translateModeName("hotZone2v2", locale);
    expect(name).not.toBe("hotZone2v2");
    await mockPlayer(page, { name: "E2E Player", map: "Belle's Rock" });
    await page.goto(`${localizedHref(locale, "/")}?tag=${tag}`);
    // The best mode on the overview comes from the same battle and uses the catalog passed to the page.
    await expect(page.locator("main").getByText(name, { exact: true }).first()).toBeVisible();

    await page.getByRole("button", { name: getMessages(locale).home.tabs.matches, exact: true }).click();
    const modeFilter = page.locator("select").filter({ has: page.locator('option[value="hotZone2v2"]') });
    await modeFilter.selectOption({ label: name });
    await expect(modeFilter).toHaveValue("hotZone2v2");
    await expect(page.getByText("hotZone2v2")).toHaveCount(0);
  });
}

test("player and club names that match game terms are not translated", async ({ page }) => {
  await mockPlayer(page, { name: "SHELLY", club: "Brawl Ball" });
  await openBattles(page);
  await expect(page.getByRole("heading", { level: 1, name: "SHELLY", exact: true })).toBeVisible();
  await expect(page.getByText(/Brawl Ball$/)).toBeVisible();
  await page.getByRole("button", { name: /2대2 핫 존/ }).click();
  const card = page.getByRole("dialog").getByRole("button", { name: /SHELLY/ });
  await expect(card.getByText("SHELLY", { exact: true })).toBeVisible();
  await expect(card.getByText("쉘리", { exact: true })).toBeVisible();
});

test("a mode icon that fails to load is replaced by the generic symbol", async ({ page }) => {
  await page.route("https://cdn.brawlify.com/game-modes/**", route => route.abort("failed"));
  await mockPlayer(page, { name: "E2E Player" });
  await openBattles(page);
  const row = page.getByRole("button", { name: /2대2 핫 존/ });
  await expect(row.locator("svg")).toBeVisible();
  await expect(row.locator(modeIcon)).toHaveCount(0);
  await row.click();
  const heading = page.getByRole("dialog").getByRole("heading", { level: 2 });
  await expect(heading.locator("svg")).toBeVisible();
  await expect(heading.locator(modeIcon)).toHaveCount(0);
  await expect(heading).toHaveText("2대2 핫 존");
});

test("a mode icon that loads is kept and needs no replacement", async ({ page }) => {
  await mockPlayer(page, { name: "E2E Player" });
  await openBattles(page);
  const row = page.getByRole("button", { name: /2대2 핫 존/ });
  await expect(row.locator(modeIcon)).toBeVisible();
  await expect(row.locator("svg")).toHaveCount(0);
});

test("German comparison uses German labels and percent format", async ({ page }) => {
  await mockPlayer(page, { name: "E2E Player" });
  await page.goto(`${localizedHref("de", "/compare")}?a=${tag}&b=${rivalTag}`);
  await expect(page.getByRole("region", { name: "Spieler A", exact: true })).toContainText("E2E Player");
  await expect(page.getByRole("region", { name: "Spieler B", exact: true })).toContainText("E2E Player");
  await expect(page.getByText(/^\d{1,3},\d\s%$/)).toHaveCount(2);
});

/** Fails when any text runs past the viewport or an ancestor that cuts off overflowing content. */
async function expectFullyVisible(target: Locator) {
  await expect(target).toBeVisible();
  const overflow = await target.evaluate(element => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const rects = [...range.getClientRects()];
    let right = document.documentElement.clientWidth;
    for (let node: Element | null = element; node; node = node.parentElement) {
      if (getComputedStyle(node).overflowX !== "visible") right = Math.min(right, node.getBoundingClientRect().right);
    }
    return Math.max(...rects.map(rect => rect.right)) - right;
  });
  expect(overflow).toBeLessThanOrEqual(1);
}

/** Fails when an ellipsis hides part of any text inside the scope. */
async function expectNoCutOffText(scope: Locator) {
  const cutOff = await scope.evaluate(root => [...root.querySelectorAll<HTMLElement>("*")]
    .filter(element => element.getClientRects().length > 0
      && getComputedStyle(element).textOverflow === "ellipsis"
      && element.scrollWidth > element.clientWidth + 1)
    .map(element => element.textContent));
  expect(cutOff).toEqual([]);
}

/** Fails when a word is split across two lines. */
async function expectWholeWords(target: Locator) {
  const split = await target.evaluate(element => {
    const words: string[] = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const match of (node.textContent ?? "").matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const lines = new Set([...range.getClientRects()].map(rect => Math.round(rect.top)));
        if (lines.size > 1) words.push(match[0]);
      }
    }
    return words;
  });
  expect(split).toEqual([]);
}

async function expectNoSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

async function openBattles(page: Page) {
  await page.goto(`/?tag=${tag}`);
  await page.getByRole("button", { name: getMessages("ko").home.tabs.matches, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

async function mockPlayer(page: Page, { name, club, map = "Hard Rock Mine" }: { name: string; club?: string; map?: string }) {
  await page.route(/\/api\/player\/skins\?tag=/, route => route.fulfill({ status: 204 }));
  await page.route(/\/api\/player\/summary\?tag=/, route => route.fulfill({ json: {
    stats: { totalGames: 0, brawlers: [] },
    history: { totalTrackedGames: 1337, trackedDays: 1, totalTrophyDelta: 1070,
      daily: [{ day: "2026-10-12", plays: 20, wins: 13, defeats: 7, draws: 0, trophyDelta: 16 }],
      topModes: [{ name: "hotZone2v2", plays: 1222, wins: 814, winRate: 63.6, trophyDelta: 1180 },
        { name: "trioShowdown", plays: 115, wins: 59, winRate: 51.3, trophyDelta: -110 }],
      topMaps: [{ name: "Belle's Rock", plays: 1222, wins: 814, winRate: 63.6, trophyDelta: 1180 },
        { name: "Dont Turn Around", plays: 115, wins: 59, winRate: 51.3, trophyDelta: -110 }] },
  } }));
  await page.route(/\/api\/player\/matches\?tag=/, route => route.fulfill({ json: {
    storageStatus: "saved",
    items: [{
      battleTime: "20261012T123045.000Z",
      event: { mode: "hotZone2v2", map },
      battle: {
        type: "normal", result: "victory", duration: 120, trophyChange: 8, starPlayer: { tag: `#${tag}` },
        teams: [
          [{ tag: `#${tag}`, name, brawler: { id: 16000000, name: "SHELLY", power: 11, trophies: 1250 } }],
          [{ tag: `#${rivalTag}`, name: "Opponent", brawler: { id: 16000001, name: "COLT", power: 9, trophies: 400 } }],
        ],
      },
    }],
  } }));
  await page.route(/\/api\/player\?tag=/, route => route.fulfill({ json: {
    tag: `#${new URL(route.request().url()).searchParams.get("tag")}`, name,
    ...(club ? { club: { tag: "#CLUB", name: club } } : {}),
    trophies: 12345, highestTrophies: 13000, expLevel: 50,
    "3vs3Victories": 100, soloVictories: 20, duoVictories: 30,
    brawlers: [
      { id: 16000000, name: "SHELLY", power: 11, trophies: 1250, highestTrophies: 1300,
        skin: { id: 29001459, name: "InsectManBrawlentineChroma2" },
        gadgets: [{ id: 23000255, name: "CLAY PIGEONS" }], starPowers: [{ id: 23000076, name: "SHELL SHOCK" }],
        hyperCharges: [], gears: [{ id: 62000017, name: "GADGET COOLDOWN" }] },
      { id: 16000091, name: "BUZZ LIGHTYEAR", power: 9, trophies: 900, highestTrophies: 1000,
        gadgets: [], starPowers: [], hyperCharges: [], gears: [] },
    ],
  } }));
}

async function mockAccount(page: Page, playerName: string) {
  await page.route("**/api/admin/access", route => route.fulfill({ status: 404 }));
  await page.route("**/api/account/minigame-bests", route => route.fulfill({ json: { records: [] } }));
  await page.route("**/api/account/dashboard", route => route.fulfill({ json: {
    defaultPlayerTag: tag, rankings: [],
    player: { tag, name: playerName, iconId: null, trophies: 12345, highestTrophies: 13000,
      victories3v3: 100, brawlerCount: 1 },
  } }));
  await page.route("**/api/account", route => route.fulfill({ json: {
    state: "account", syncEnabled: false,
    account: {
      id: "00000000-0000-4000-8000-000000000001", nickname: "Display QA",
      defaultPlayerTag: tag, profileRevision: 1, onboardingComplete: true,
      onboardingCompletedAt: "2026-01-01T00:00:00Z", policyReady: true,
      eligibilityPolicyTexts: null, eligibilityRules: null, policyVersions: null,
    },
  } }));
}
