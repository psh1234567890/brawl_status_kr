import { expect, test, type Page } from "@playwright/test";

// Crawlers that run the page's scripts never navigate, so link prefetches and usage events
// made on their behalf only add function invocations. Visitors still report usage and may prefetch on intent.
const crawlers = {
  "meta-webindexer": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 (compatible; meta-webindexer/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler))",
  GPTBot: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.4; +https://openai.com/gptbot)",
  Googlebot: "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.8127.107 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
};
const paths = ["/", "/en", "/ja/brawlers", "/fr/meta"];

test.beforeEach(async ({ context }) => {
  await context.addCookies([{ name: "brawl-locale", value: "ko", url: "http://localhost:3020" }]);
});

for (const [name, userAgent] of Object.entries(crawlers)) {
  test.describe(name, () => {
    test.use({ userAgent });
    for (const path of paths) {
      test(`${name} makes no link prefetch or usage request on ${path}`, async ({ page }) => {
        const seen = await visit(page, path);
        console.log(`[crawler-requests] ${name} ${path} prefetches=${seen.prefetches} usageEvents=${seen.usageEvents}`);
        expect(seen.prefetches).toBe(0);
        expect(seen.usageEvents).toBe(0);
        // The page itself still renders its navigation for the crawler to follow.
        expect(await page.locator("header a[href]").count()).toBeGreaterThan(3);
      });
    }
  });
}

for (const path of paths) {
  test(`a visitor reports a page view and prefetches only on intent on ${path}`, async ({ page }) => {
    const seen = await visit(page, path);
    console.log(`[crawler-requests] visitor ${path} prefetches=${seen.prefetches} usageEvents=${seen.usageEvents}`);
    expect(seen.prefetches).toBe(0);
    expect(seen.usageEvents).toBeGreaterThan(0);
    const menu = page.locator('header nav a[href$="/minigames"]:visible').first();
    if (path === "/en") await menu.focus();
    else await menu.hover();
    await expect.poll(() => seen.prefetches).toBeGreaterThan(0);
    await menu.click();
    await expect(page).toHaveURL(/\/minigames$/);
    await page.goBack();
    expect(new URL(page.url()).pathname).toBe(path);
  });
}

async function visit(page: Page, path: string) {
  const seen = { prefetches: 0, usageEvents: 0 };
  await page.route("**/api/events", route => route.fulfill({ json: { active: [], upcoming: [], fetchedAt: new Date().toISOString() } }));
  await page.route("**/api/usage/event", route => {
    seen.usageEvents += 1;
    return route.fulfill({ status: 204 });
  });
  // No navigation happens after the first load, so every RSC request here is a prefetch.
  page.on("request", request => {
    if (request.headers().rsc === "1") seen.prefetches += 1;
  });
  await page.goto(path);
  await expect(page.locator("header a[href]").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500);
  return seen;
}
