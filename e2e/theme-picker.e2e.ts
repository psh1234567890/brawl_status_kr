import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import { getThemeMessages } from "../src/i18n/themeMessages";
import { locales, type Locale } from "../src/i18n/config";

const origin = "https://k10-theme.test";
let javascript: string;
let css: string;

test.beforeAll(async () => {
  const { outputFiles } = await build({
    entryPoints: ["e2e/fixtures/theme-picker.tsx"], bundle: true, jsx: "automatic",
    outdir: "unused-k10-theme", write: false, define: { "process.env": "{}" },
  });
  javascript = outputFiles.find(file => file.path.endsWith(".js"))!.text;
  css = outputFiles.find(file => file.path.endsWith(".css"))!.text;
});

async function open(page: Page, locale: Locale = "en", width = 390) {
  await page.setViewportSize({ width, height: 820 });
  await page.route(origin + "/theme.js", route => route.fulfill({ contentType: "text/javascript", body: javascript }));
  await page.route(origin + "/theme.css", route => route.fulfill({ contentType: "text/css", body: css }));
  await page.route(url => url.origin === origin && url.pathname === "/", route => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}body{font:16px system-ui;background:var(--background,white);color:var(--foreground,#232238)}main{display:grid;gap:12px;max-width:850px;margin:auto}</style><link rel="stylesheet" href="/theme.css"><main id="root"></main><script defer src="/theme.js"></script>',
  }));
  await page.goto(origin + "/?locale=" + locale);
}

test("keyboard selection changes the theme once and system preference controls the system option", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await open(page, "en", 360);
  const html = page.locator("html");
  const picker = page.getByRole("combobox", { name: "Theme" });
  const count = page.getByLabel("Change count");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(picker).toHaveValue("system");
  await picker.focus();
  await page.keyboard.press("ArrowDown");
  await expect(picker).toHaveValue("light");
  await expect(html).toHaveAttribute("data-theme", "light");
  await expect(count).toHaveText("1");
  await page.emulateMedia({ colorScheme: "light" });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(html).toHaveAttribute("data-theme", "light");
  await expect(count).toHaveText("1");
  await picker.selectOption("system");
  await expect(count).toHaveText("2");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(html).toHaveAttribute("data-theme", "light");
});

test("the picker stays usable when the parent cannot read or write storage", async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ["getItem", "setItem"] as const) {
      const original = Storage.prototype[name];
      Object.defineProperty(Storage.prototype, name, { configurable: true, value(this: Storage, key: string, value?: string) {
        if (key === "brawloop.theme.v1") throw new DOMException("Blocked", "SecurityError");
        return Reflect.apply(original, this, value === undefined ? [key] : [key, value]);
      } });
    }
  });
  await page.emulateMedia({ colorScheme: "dark" });
  await open(page);
  const html = page.locator("html");
  const picker = page.getByRole("combobox", { name: "Theme" });
  await expect(picker).toHaveValue("system");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await picker.selectOption("light");
  await expect(html).toHaveAttribute("data-theme", "light");
  await expect(picker).toHaveValue("light");
  await page.reload();
  await expect(picker).toHaveValue("system");
  await expect(html).toHaveAttribute("data-theme", "dark");
});

test("light and dark surfaces, controls and selected filters have visible contrast", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "en", 1280);
  const picker = page.getByRole("combobox", { name: "Theme" });
  const profile = page.getByRole("article", { name: "Theme fixture" });
  const selected = page.locator('button[aria-pressed="true"]');
  for (const value of ["light", "dark"] as const) {
    await picker.selectOption(value);
    await expect(page.locator("html")).toHaveAttribute("data-theme", value);
    for (const element of [picker, profile, selected]) {
      const ratios = await element.evaluate(node => {
        function luminance(color: string) {
          return (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number)
            .map(channel => channel / 255).map(channel => channel <= 0.04045
              ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
            .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
        }
        function ratio(a: string, b: string) {
          const [high, low] = [luminance(a), luminance(b)].sort((a, b) => b - a);
          return (high + 0.05) / (low + 0.05);
        }
        const style = getComputedStyle(node);
        return { text: ratio(style.color, style.backgroundColor), border: ratio(style.borderTopColor, style.backgroundColor) };
      });
      expect(ratios.text).toBeGreaterThanOrEqual(4.5);
      if (element === picker) expect(ratios.border).toBeGreaterThanOrEqual(3);
    }
  }
});

test("localized theme choices fit ten locales at mobile and desktop widths", async ({ page }) => {
  for (const [index, locale] of locales.entries()) {
    await open(page, locale, [360, 390, 1280][index % 3]);
    const copy = getThemeMessages(locale);
    const picker = page.getByRole("combobox", { name: copy.label });
    await expect(picker.getByRole("option")).toHaveText([copy.system, copy.light, copy.dark]);
    await picker.selectOption("dark");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
