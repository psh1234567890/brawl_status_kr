import { expect, test } from "@playwright/test";
import { locales, localizedHref } from "../src/i18n/config";
import { publishedUpdates } from "../src/i18n/publishedUpdates";
import { updateLabels } from "../src/i18n/updateLabels";
import { supportMessages } from "../src/i18n/supportMessages";

test.beforeEach(async ({ page, baseURL }) => {
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    if (url.pathname === "/api/account") return route.fulfill({ json: { state: "guest" } });
    if (url.pathname.startsWith("/api/")) return route.abort();
    return route.continue();
  });
});

test("support links, public release dates and safe email targets work across all languages", async ({ page }) => {
  test.setTimeout(100_000);
  await page.setViewportSize({ width: 320, height: 640 });
  let recipient: string | undefined;
  for (const locale of locales) {
    const updates = localizedHref(locale, "/updates");
    const contact = localizedHref(locale, "/contact");
    const privacy = localizedHref(locale, "/privacy");
    const response = await page.goto(updates);
    expect(response?.status(), locale).toBe(200);
    await expect(page.locator("main h1")).toHaveText(updateLabels[locale]);
    await expect(page.locator("main time")).toHaveCount(publishedUpdates.length);
    await expect(page.locator("main time").first()).toHaveAttribute("datetime", publishedUpdates[0].date);
    await expect(page.locator("main li")).toHaveText([...publishedUpdates.flatMap(item => item.changes[locale])]);
    await expect(page.locator("footer a[href='" + updates + "']")).toHaveText(updateLabels[locale]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), locale).toBeLessThanOrEqual(320);
    await page.locator("main a[href='" + contact + "#email']").click();
    await expect(page.locator("#email")).toBeInViewport();
    const address = page.locator("#email a[href^='mailto:']");
    await expect(address).toBeVisible();
    recipient ??= (await address.getAttribute("href"))!;
    expect(recipient).toMatch(/^mailto:[^?&#\s]+@[^?&#\s]+$/);
    expect((await address.getAttribute("href")) === recipient).toBe(true);
    expect((await address.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(page.locator("#email")).toContainText(supportMessages[locale].safety);
    await expect(page.locator("a[href='" + updates + "']")).toBeVisible();
    await page.locator('a[href="#report"]').click();
    await expect(page.locator("#report")).toBeInViewport();
    await expect(page.locator("#report")).toContainText(supportMessages[locale].steps);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), locale).toBeLessThanOrEqual(320);
    await page.locator("a[href='" + privacy + "#requests']").click();
    const requests = page.locator("#requests");
    await expect(requests).toBeInViewport();
    expect(await requests.locator("a[href^='mailto:']").getAttribute("href") === recipient).toBe(true);
    await expect(requests.locator("a[href='" + contact + "#report']")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), locale).toBeLessThanOrEqual(320);
  }
});

test("support language switching preserves the report section and stays read-only", async ({ page }) => {
  const mutations: string[] = [];
  page.on("request", request => {
    if (request.method() === "POST" && request.url().includes("/api/community/")) mutations.push(request.url());
  });
  await page.goto("/contact#report");
  await page.locator("select").selectOption("pt-br");
  await expect(page).toHaveURL(/\/pt-br\/contact#report$/);
  await expect(page.locator("#report")).toBeInViewport();
  await page.locator("a[href='/pt-br/updates']").click();
  await expect(page).toHaveURL(/\/pt-br\/updates$/);
  await expect(page.locator("main h1")).toHaveText(updateLabels["pt-br"]);
  expect(mutations).toEqual([]);
});
