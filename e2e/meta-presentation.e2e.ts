import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import { localizedHref, locales, type Locale } from "../src/i18n/config";
import { formatMetaMinimumOption, formatMetaMinimumSample } from "../src/i18n/formatters";
import { getMessages } from "../src/i18n/messages";
import { statStatusMessages } from "../src/i18n/statStatusMessages";
import { readContrast } from "./fixtures/theme-contrast";

const origin = "https://k19-meta.test";
let files: Record<string, string>;

test.beforeAll(async () => {
  const { outputFiles } = await build({
    entryPoints: ["e2e/fixtures/meta-presentation.tsx"], bundle: true, jsx: "automatic",
    outdir: "unused-k19-meta", write: false, define: { "process.env": "{}" },
  });
  files = Object.fromEntries(outputFiles.map(file => [file.path.split(/[\\/]/).at(-1)!, file.text]));
});

async function open(page: Page, lang: Locale, theme: string, width: number) {
  await page.setViewportSize({ width, height: 844 });
  await page.goto(`${origin}/?lang=${lang}&theme=${theme}`);
}

test.beforeEach(async ({ page }) => {
  await page.route(origin + "/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/meta-presentation.css"><style>*{box-sizing:border-box}body{margin:16px;font:1rem system-ui;background:var(--theme-surface);color:var(--theme-text)}main{display:grid;gap:12px;max-width:960px;margin:auto}label{display:grid}</style><main id="root"></main><script defer src="/meta-presentation.js"></script>',
    });
    const file = files[path.slice(1)];
    return file ? route.fulfill({ contentType: path.endsWith(".css") ? "text/css" : "text/javascript", body: file }) : route.abort();
  });
});

for (const theme of ["light", "dark"]) {
  test(`recommendation headings, controls and messages fit ten locales in ${theme}`, async ({ page }) => {
    for (const locale of locales) {
      await open(page, locale, theme, 320);
      const { meta, common } = getMessages(locale);
      const select = page.getByRole("combobox", { name: meta.minimumSample, exact: true });
      const title = page.getByRole("heading", { level: 2 }).locator("span").first();
      const retry = page.getByRole("button", { name: statStatusMessages[locale].retry, exact: true });

      await expect(title).toContainText(meta.recommendation);
      await expect(select.locator("option:checked")).toHaveText(formatMetaMinimumOption(locale, 5));
      await expect(page.getByRole("alert")).toHaveText(meta.error);
      await expect(page.getByRole("link", { name: common.maps, exact: true })).toHaveAttribute("href", localizedHref(locale, "/maps"));
      await expect(retry).toBeVisible();
      for (const element of [title, select, retry, page.getByRole("alert")]) {
        expect(await element.evaluate(readContrast)).toBeGreaterThanOrEqual(4.5);
      }
      expect(await select.evaluate(element => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    }
  });
}

test("retry, loading, empty and undersampled recommendations remain distinct", async ({ page }) => {
  for (const width of [320, 360, 390, 412, 1280]) {
    await open(page, "ko", "dark", width);
    const { meta } = getMessages("ko");
    const select = page.getByRole("combobox", { name: meta.minimumSample, exact: true });
    await expect(select).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(select).toBeFocused();
    await expect(select).toHaveCSS("outline-style", "solid");
    await select.selectOption("10");
    await expect(page.getByRole("heading", { level: 2 })).toContainText(formatMetaMinimumSample("ko", 10));
    await page.keyboard.press("Tab");
    const retry = page.getByRole("button", { name: "다시 시도", exact: true });
    await expect(retry).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("status")).toHaveText(meta.loading);
    await expect(page.getByRole("alert")).toHaveCount(0);
    await page.getByRole("button", { name: "Resolve empty" }).click();
    await expect(page.getByRole("status")).toHaveText(meta.noMaps);
    await page.getByRole("button", { name: "Resolve unsampled map" }).click();
    await expect(page.getByRole("status")).toContainText(meta.insufficient);
    await expect(page.getByText(meta.noMaps, { exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width === 390) await page.screenshot({ path: test.info().outputPath("k19-meta-dark-390.png"), animations: "disabled" });
  }
});
