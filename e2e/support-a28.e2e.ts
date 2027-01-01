import { expect, test } from "@playwright/test";
import { locales, localizedHref } from "../src/i18n/config";
import { publishedUpdates } from "../src/i18n/publishedUpdates";
import { updateLabels } from "../src/i18n/updateLabels";
import { supportMessages } from "../src/i18n/supportMessages";
import { themeKey } from "../src/utils/theme";
import { readContrast } from "./fixtures/theme-contrast";

test.beforeEach(async ({ page, baseURL }) => {
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    if (url.pathname === "/api/account") return route.fulfill({ json: { state: "guest" } });
    if (url.pathname === "/api/usage/event") return route.fulfill({ status: 204 });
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

for (const theme of ["light", "dark"]) {
  test(`Korean support shortcuts and report guidance on the actual page in ${theme}`, async ({ page, browserName }, testInfo) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
      // Chromium builds without Web Bluetooth warn about the explicit deny rule.
      // Assert the actual response policy below, even on those builds.
      if (browserName === "chromium" && message.type() === "warning"
        && message.text() === "Error with Permissions-Policy header: Unrecognized feature: 'bluetooth'.") return;
      // Firefox repairs glyph bounds in the existing brand font. Check that the face still loads below.
      if (browserName === "firefox" && message.type() === "warning"
        && message.text().includes("glyf: Glyph bbox was incorrect; adjusting")
        && message.text().includes("/fonts/brand/LilitaOne-Regular.ttf")) return;
      if (["warning", "error"].includes(message.type())) errors.push(message.text());
    });
    await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: themeKey, value: theme });
    for (const width of [320, 360, 390, 412, 1280]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 800 });
      const contact = await page.goto("/contact");
      expect(await contact?.headerValue("permissions-policy")).toMatch(/(?:^|,)\s*bluetooth=\(\)\s*(?:,|$)/);
      await expect(page).toHaveURL(/\/contact$/);
      await expect(page).toHaveTitle(/문의/);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.locator("main h1")).toBeVisible();
      await expect(page.locator("nextjs-portal, #webpack-dev-server-client-overlay")).toHaveCount(0);
      const email = page.locator("#email a[href^='mailto:']");
      const report = page.locator("nav a[href='#report']");
      for (const link of [email, report]) {
        await expect(link).toBeInViewport({ ratio: 0.99 });
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        expect(await link.evaluate(readContrast)).toBeGreaterThanOrEqual(4.5);
      }
      if (width === 320 || width === 1280) {
        await page.screenshot({ path: testInfo.outputPath("contact-" + width + ".png"), mask: [email], maskColor: "#64748b" });
      }
      await report.click();
      await expect(page).toHaveURL(/\/contact#report$/);
      await expect(page.locator("#report")).toBeInViewport();
      await expect(page.locator("#report")).toContainText(supportMessages.ko.steps);
      await page.locator("#report a[href='#email']").click();
      await expect(page.locator("#email")).toBeInViewport();
      await page.locator("nav a[href='/updates']").click();
      await expect(page).toHaveURL(/\/updates$/);
      await expect(page.locator("main h1")).toHaveText(updateLabels.ko);
      await expect(page.locator("main time").first()).toBeVisible();
      if (browserName === "firefox") {
        expect(await page.evaluate(async () => (await document.fonts.load('16px "Brand Lilita"')).length)).toBeGreaterThan(0);
      }
      if (width === 320 || width === 1280) {
        await page.screenshot({ path: testInfo.outputPath("updates-" + width + ".png") });
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    expect(errors).toEqual([]);
  });
}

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
