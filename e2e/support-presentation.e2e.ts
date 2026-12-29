import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import { localizedHref, locales, numberLocales } from "../src/i18n/config";
import { getDocumentPageMessages } from "../src/i18n/documentPageMessages";
import { privacyReportLabels } from "../src/i18n/privacyComplianceMessages";
import { publishedUpdates } from "../src/i18n/publishedUpdates";
import { supportMessages } from "../src/i18n/supportMessages";
import { updateLabels } from "../src/i18n/updateLabels";
import { readContrast } from "./fixtures/theme-contrast";

const origin = "https://k20-support.test";
const plainAddress = "mailto:mobile.support@example.test";
let files: Record<string, string>;

test.beforeAll(async () => {
  const { outputFiles } = await build({
    entryPoints: ["e2e/fixtures/support-presentation.tsx"], bundle: true, jsx: "automatic",
    outdir: "unused-k20-support", write: false, define: { "process.env": "{}" },
  });
  files = Object.fromEntries(outputFiles.map(file => [file.path.split(/[\\/]/).at(-1)!, file.text]));
});

test.beforeEach(async ({ page }) => {
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || url.pathname.startsWith("/api/")) return route.abort();
    const file = files[url.pathname.slice(1)];
    if (file) {
      const contentType = url.pathname.endsWith(".css") ? "text/css" : "text/javascript";
      return route.fulfill({ body: file, contentType });
    }
    return route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/support-presentation.css"><style>*{box-sizing:border-box}body{margin:0;background:var(--theme-surface);color:var(--theme-text);font:1rem/1.55 system-ui}main{max-width:720px;margin:auto;padding:1rem;overflow-wrap:anywhere}h1,h2,p,ul{margin:0}p+p{margin-top:.5rem}</style><main id="root"></main><script defer src="/support-presentation.js"></script>',
    });
  });
});

async function expectFit(page: Page, width: number) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}

for (const theme of ["light", "dark"]) {
  test(`ten languages preserve the mobile support and update routes in ${theme}`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.addInitScript(value => localStorage.setItem("fixture-theme", value), theme);
    for (const locale of locales) {
      const contact = localizedHref(locale, "/contact");
      const privacy = localizedHref(locale, "/privacy");
      const updates = localizedHref(locale, "/updates");
      const copy = supportMessages[locale];
      await page.goto(origin + contact);

      const email = page.locator("#email a[href^='mailto:']");
      await expect(email).toHaveAttribute("href", plainAddress);
      await expect(email).toBeInViewport({ ratio: 1 });
      await expect(page.locator("#email")).toContainText(copy.emailApp);
      await expect(page.locator("#email")).toContainText(copy.safety);
      expect(await email.evaluate(readContrast)).toBeGreaterThanOrEqual(4.5);

      const shortcuts = page.getByRole("navigation", { name: getDocumentPageMessages(locale).contact.title });
      for (const [name, href] of [[copy.report, "#report"], [privacyReportLabels[locale], privacy + "#requests"], [updateLabels[locale], updates]]) {
        const link = shortcuts.getByRole("link", { name, exact: true });
        await expect(link).toHaveAttribute("href", href);
        expect(Math.round((await link.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
        expect(await link.evaluate(readContrast)).toBeGreaterThanOrEqual(4.5);
      }
      await expectFit(page, 320);

      await page.goto(origin + privacy + "#requests");
      await expect(page.locator("#requests a[href^='mailto:']")).toHaveAttribute("href", plainAddress);
      await expect(page.locator("#requests a").last()).toHaveAttribute("href", contact + "#report");
      await expectFit(page, 320);

      await page.goto(origin + updates);
      const date = new Intl.DateTimeFormat(numberLocales[locale], { dateStyle: "long", timeZone: "Asia/Seoul" });
      const dates = publishedUpdates.map(entry => entry.date).sort().reverse();
      await expect(page.locator("time")).toHaveText(dates.map(value => date.format(new Date(value + "T00:00:00+09:00"))));
      await expect(page.locator("main li")).toHaveText(publishedUpdates.slice().sort((a, b) => b.date.localeCompare(a.date)).flatMap(entry => entry.changes[locale]));
      await expect(page.locator("main a")).toHaveAttribute("href", contact + "#email");
      await expectFit(page, 320);
    }
  });
}

test("Korean support puts email first, supports keyboard navigation and wraps very long addresses", async ({ page, browserName }) => {
  const unexpectedRequests: string[] = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      unexpectedRequests.push(request.url());
    }
  });
  await page.addInitScript(() => localStorage.setItem("fixture-theme", "dark"));
  for (const width of [320, 360, 390, 412, 1280]) {
    await page.setViewportSize({ width, height: 568 });
    await page.goto(origin + "/contact?long");
    const report = page.getByRole("navigation").getByRole("link", { name: supportMessages.ko.report });
    const email = page.locator("#email a[href^='mailto:']");
    await expect(email).toBeVisible();
    expect(Math.round((await email.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
    if (width === 320) {
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    }
    await expectFit(page, width);

    // WebKit uses platform link-tabbing preferences. Start on the link there and test keyboard activation.
    if (browserName === "webkit") await email.focus();
    else await page.keyboard.press("Tab");
    await expect(email).toBeFocused();
    await expect(email).toHaveCSS("outline-style", "solid");
    if (browserName === "webkit") await report.focus();
    else await page.keyboard.press("Tab");
    await expect(report).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#report$/);
    await expect(page.locator("#report")).toBeInViewport();
    await expect(page.locator("#report")).toContainText(supportMessages.ko.steps);
    await page.locator("#report a[href='#email']").click();
    await expect(page).toHaveURL(/#email$/);
    await expect(page.locator("#email")).toBeInViewport();
  }
  expect(unexpectedRequests).toEqual([]);
});
