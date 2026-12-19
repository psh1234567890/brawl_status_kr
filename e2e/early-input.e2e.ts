import { pixel } from "./fixtures/pixel";
import { expect, test, type Locator, type Page } from "@playwright/test";

// On a slow connection the page is readable before its scripts have loaded. Each test holds the
// scripts back, uses a control in that state, then lets the scripts load. Synthetic players only.
const alphaTag = "9C82J8YPP";
const betaTag = "2PY";

test.beforeEach(async ({ context, page }) => {
  await context.addCookies([{ name: "brawl-locale", value: "ko", url: "http://localhost:3020" }]);
  await page.route("https://cdn.brawlify.com/**", route => route.fulfill({ contentType: "image/png", body: pixel }));
  await page.route("**/api/usage/event", route => route.fulfill({ status: 204 }));
  await page.route("**/api/events", route => route.fulfill({ json: { active: [], upcoming: [], fetchedAt: new Date().toISOString() } }));
  await page.route(/\/api\/player\/skins\?tag=/, route => route.fulfill({ status: 204 }));
  await page.route(/\/api\/player\/matches\?tag=/, route => route.fulfill({ json: { storageStatus: "saved", items: [] } }));
  await page.route(/\/api\/player\/summary\?tag=/, route => route.fulfill({ status: 404, json: {} }));
  await page.route(/\/api\/player\?tag=/, route => {
    const tag = new URL(route.request().url()).searchParams.get("tag") ?? "";
    return route.fulfill({ json: player(tag) });
  });
});

for (const comparison of [true, false]) {
  test(`an early edit wins over a shared ${comparison ? "comparison" : "profile"} link`, async ({ page }) => {
    const scripts = await holdScripts(page);
    const edited = "88PY2";
    const lookedUp: string[] = [];
    page.on("request", request => {
      const url = new URL(request.url());
      if (url.pathname === "/api/player") lookedUp.push(url.searchParams.get("tag") ?? "");
    });
    await page.goto(comparison ? `/compare?a=${alphaTag}&b=${betaTag}` : `/?tag=${alphaTag}`, { waitUntil: "commit" });
    const field = page.getByRole("textbox", { name: comparison ? "플레이어 A 태그" : "플레이어 태그" });
    await field.fill(edited);
    expect(await isInteractive(field)).toBe(false);
    scripts.release();
    await waitUntilInteractive(field);
    await expect(field).toHaveValue(edited);
    expect(lookedUp).toEqual([]);
    await field.press("Enter");
    await expect(page.getByRole("heading", { name: "Player " + edited })).toBeVisible();
    if (comparison) await expect(page.getByRole("heading", { name: "Player " + betaTag })).toBeVisible();
    expect(lookedUp).not.toContain(alphaTag);
  });
}

test.describe("comparison tags", () => {
  test("both tags typed before the scripts load are the ones compared", async ({ page }) => {
    const scripts = await holdScripts(page);
    await page.goto("/compare", { waitUntil: "commit" });
    const a = page.getByRole("textbox", { name: "플레이어 A 태그" });
    const b = page.getByRole("textbox", { name: "플레이어 B 태그" });
    await a.fill("#" + alphaTag);
    await b.fill(betaTag);
    expect(await isInteractive(a)).toBe(false);

    scripts.release();
    await waitUntilInteractive(a);
    await expect(a).toHaveValue("#" + alphaTag);
    await expect(b).toHaveValue(betaTag);
    await page.getByRole("button", { name: "비교하기" }).click();

    await expect(page.locator("form [role='alert']")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Player " + alphaTag })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Player " + betaTag })).toBeVisible();
    await expect(page).toHaveURL(/\/compare\?a=9C82J8YPP&b=2PY$/);
  });

  test("a tag typed before the scripts load is not wiped by typing the other one afterwards", async ({ page }) => {
    const scripts = await holdScripts(page);
    await page.goto("/compare", { waitUntil: "commit" });
    const a = page.getByRole("textbox", { name: "플레이어 A 태그" });
    const b = page.getByRole("textbox", { name: "플레이어 B 태그" });
    await a.fill("#" + alphaTag);
    expect(await isInteractive(a)).toBe(false);

    scripts.release();
    await waitUntilInteractive(a);
    await b.fill(betaTag);
    await expect(a).toHaveValue("#" + alphaTag);
    await page.getByRole("button", { name: "비교하기" }).click();

    await expect(page.getByRole("heading", { name: "Player " + alphaTag })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Player " + betaTag })).toBeVisible();
  });

  test("pressing compare before the scripts load still compares the typed tags", async ({ page }) => {
    const scripts = await holdScripts(page);
    await page.goto("/compare", { waitUntil: "commit" });
    const a = page.getByRole("textbox", { name: "플레이어 A 태그" });
    await a.fill("#" + alphaTag);
    await page.getByRole("textbox", { name: "플레이어 B 태그" }).fill(betaTag);
    expect(await isInteractive(a)).toBe(false);
    await page.getByRole("button", { name: "비교하기" }).click();
    await expect(page).toHaveURL(/\/compare\?a=(%23|#)?9C82J8YPP&b=2PY$/);

    scripts.release();
    await expect(page.getByRole("heading", { name: "Player " + alphaTag })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Player " + betaTag })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "플레이어 A 태그" })).toHaveValue(alphaTag);
  });
});

test.describe("home search tag", () => {
  test("a tag typed before the scripts load is the one searched", async ({ page }) => {
    const scripts = await holdScripts(page);
    await page.goto("/", { waitUntil: "commit" });
    const tag = page.getByRole("textbox", { name: "플레이어 태그" });
    await tag.fill("#" + alphaTag);
    expect(await isInteractive(tag)).toBe(false);

    scripts.release();
    await waitUntilInteractive(tag);
    await expect(tag).toHaveValue("#" + alphaTag);
    await tag.press("Enter");

    await expect(page.getByRole("heading", { level: 1, name: "Player " + alphaTag })).toBeVisible();
    await expect(page).toHaveURL(/\?tag=9C82J8YPP$/);
  });

  test("pressing search before the scripts load still searches the typed tag", async ({ page }) => {
    const scripts = await holdScripts(page);
    await page.goto("/", { waitUntil: "commit" });
    const tag = page.getByRole("textbox", { name: "플레이어 태그" });
    await tag.fill("#" + alphaTag);
    expect(await isInteractive(tag)).toBe(false);
    await tag.press("Enter");
    await expect(page).toHaveURL(/\?tag=(%23|#)?9C82J8YPP$/);

    scripts.release();
    await expect(page.getByRole("heading", { level: 1, name: "Player " + alphaTag })).toBeVisible();
  });
});

test.describe("language switcher", () => {
  test("a language chosen before the scripts load is applied once they have", async ({ page }) => {
    const scripts = await holdScripts(page);
    await page.goto("/skins?q=colt&sort=NAME", { waitUntil: "commit" });
    const language = page.getByRole("combobox", { name: "언어" });
    await language.selectOption("en");
    expect(await isInteractive(language)).toBe(false);

    scripts.release();
    await expect(page).toHaveURL(/\/en\/skins\?q=colt&sort=NAME$/);
    await expect(page.getByRole("heading", { level: 1, name: "Skin Catalog" })).toBeVisible();
  });

  test("a page opened in its own language does not move", async ({ page }) => {
    await page.goto("/en/skins?q=colt&sort=NAME");
    const language = page.getByRole("combobox", { name: "Language" });
    await waitUntilInteractive(language);
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveURL(/\/en\/skins\?q=colt&sort=NAME$/);
    await expect(language).toHaveValue("en");
  });
});

test.describe("catalog search", () => {
  test("a brawler name typed before the scripts load filters the list", async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "brawl-locale", value: "ko", url: baseURL as string }]);
    const scripts = await holdScripts(page);
    await page.goto("/brawlers", { waitUntil: "commit" });
    const search = page.getByRole("searchbox", { name: "브롤러 이름 검색" });
    await search.fill("shelly");
    expect(await isInteractive(search)).toBe(false);

    scripts.release();
    await waitUntilInteractive(search);
    await expect(search).toHaveValue("shelly");
    await expect(page.locator("article").filter({ has: page.getByRole("heading", { level: 2 }) })).toHaveCount(1);
    await expect(page.getByRole("heading", { name: "쉘리", exact: true })).toBeVisible();
  });

  test("a map name typed before the scripts load filters the list", async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "brawl-locale", value: "ko", url: baseURL as string }]);
    const scripts = await holdScripts(page);
    await page.goto("/maps", { waitUntil: "commit" });
    const search = page.getByRole("searchbox");
    await search.fill("zzzz-no-such-map");
    expect(await isInteractive(search)).toBe(false);
    const before = await page.locator("main a[href^='/maps/']").count();

    scripts.release();
    await waitUntilInteractive(search);
    await expect(search).toHaveValue("zzzz-no-such-map");
    expect(before).toBeGreaterThan(0);
    await expect(page.locator("main a[href^='/maps/']")).toHaveCount(0);
  });
});

test.describe("portrait fallback", () => {
  test("a portrait that failed before the scripts loaded is still replaced", async ({ page }) => {
    await page.route("https://cdn.brawlify.com/brawlers/**", route => route.fulfill({ status: 404 }));
    const scripts = await holdScripts(page);
    await page.goto("/brawlers", { waitUntil: "commit" });
    const portrait = page.locator("article img").first();
    await expect.poll(() => portrait.evaluate(element => element instanceof HTMLImageElement && element.complete && element.naturalWidth === 0)).toBe(true);
    expect(await isInteractive(portrait)).toBe(false);

    scripts.release();
    await expect(page.locator("article img").first()).toHaveAttribute("src", /\/profile-icons\/regular\/\d+\.png$/);
  });
});

/** Keeps every script of the app from loading until release() is called. */
async function holdScripts(page: Page) {
  let release!: () => void;
  const released = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/_next/static/**/*.js", async route => {
    await released;
    await route.continue().catch(() => {});
  });
  return { release };
}

/** React attaches its props to an element once the page has become interactive. */
function isInteractive(field: Locator) {
  return field.evaluate(element => Object.keys(element).some(key => key.startsWith("__reactProps")));
}

async function waitUntilInteractive(field: Locator) {
  await expect.poll(() => isInteractive(field), { timeout: 15_000 }).toBe(true);
  // Effects that run right after the page becomes interactive have finished by the next frame.
  await field.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

function player(tag: string) {
  return {
    tag: `#${tag}`, name: `Player ${tag}`, trophies: 12345, highestTrophies: 13000, expLevel: 50,
    "3vs3Victories": 100, soloVictories: 20, duoVictories: 30,
    brawlers: [{ id: 16000000, name: "SHELLY", power: 11, trophies: 500, highestTrophies: 700,
      gadgets: [], starPowers: [], hyperCharges: [], gears: [] }],
  };
}
