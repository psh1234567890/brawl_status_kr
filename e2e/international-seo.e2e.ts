import { expect, test } from "@playwright/test";
import { localizedLocales, numberLocales } from "../src/i18n/config";
import { getComparisonMessages } from "../src/i18n/playerComparisonMessages";

test("every homepage advertises the same crawlable search icons before hydration", async ({ request, page }) => {
  for (const path of ["/", ...localizedLocales.map((locale) => "/" + locale)]) {
    const response = await request.get(path, {
      headers: { "Accept-Language": "ko", "User-Agent": "Googlebot/2.1 (+http://www.google.com/bot.html)" },
      maxRedirects: 0,
    });
    expect(response.status(), path).toBe(200);
    const html = await response.text();
    const icons = await page.evaluate((source) => {
      const doc = new DOMParser().parseFromString(source, "text/html");
      return Array.from(doc.head.querySelectorAll('link[rel="icon"]'), (link) => link.getAttribute("href"));
    }, html);
    expect(icons, path).toEqual(expect.arrayContaining(["/favicon.png", "/favicon.ico"]));
  }

  for (const path of ["/favicon.png", "/favicon.ico"]) {
    const response = await request.get(path, { headers: { "User-Agent": "Googlebot-Image/1.0" }, maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
    expect(response.headers()["x-robots-tag"] ?? "").not.toMatch(/noindex/i);
    const type = response.headers()["content-type"].split(";")[0];
    expect(type).toMatch(path.endsWith(".png") ? /^image\/png$/ : /^image\/(x-icon|vnd\.microsoft\.icon)$/);
    const data = (await response.body()).toString("base64");
    const size = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }, `data:${type};base64,${data}`);
    expect(size, path).toEqual([96, 96]);
  }
});

test("all ten comparison pages expose translated titles, canonical URLs and language links", async ({ page }) => {
  for (const locale of localizedLocales) {
    const path = "/" + locale + "/compare";
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(page).toHaveTitle(new RegExp(getComparisonMessages(locale).title));
    await expect(page.locator("meta[name=description]")).toHaveAttribute("content", getComparisonMessages(locale).description);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://www.brawl-o1.site" + path);
    await expect(page.locator('link[rel="alternate"][hreflang="ru"]')).toHaveAttribute("href", "https://www.brawl-o1.site/ru/compare");
    await expect(page.locator("html")).toHaveAttribute("lang", numberLocales[locale]);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(getComparisonMessages(locale).title);
  }
});

test("Russian HTML carries Russian structured data, not Korean product snippets", async ({ page, request }) => {
  const response = await request.get("/ru");
  expect(response.ok()).toBe(true);
  const html = await response.text();
  // An international neutral SSR root avoids falsely identifying Russian
  // content as Korean while the early script sets the exact language.
  expect(html).toContain('<html lang="und"');
  expect(html).toContain('<div lang="ru-RU"');

  await page.goto("/ru");
  await expect(page.locator("html")).toHaveAttribute("lang", "ru-RU");
  const scripts = await page.locator('script[type="application/ld+json"]').allTextContents();
  const structured = scripts.map((value) => JSON.parse(value) as {
    "@type": string; name?: string; description?: string; inLanguage?: string | string[];
  });
  const site = structured.find((schema) => schema["@type"] === "WebSite");
  const application = structured.find((schema) => schema["@type"] === "WebApplication");
  expect(site?.inLanguage).toBe("ru-RU");
  expect(site?.description).toMatch(/[А-Яа-яЁё]/);
  expect(application?.name).toBe("Brawloop");
  expect(application?.inLanguage).toContain("ru-RU");
  expect(application?.description).not.toMatch(/[가-힣]/);
});

test("public detail pages share the sitemap's canonical and ten language links", async ({ request }) => {
  const xml = await (await request.get("/sitemap.xml")).text();
  for (const kind of ["maps", "brawlers", "gamemodes"]) {
    const path = xml.match(new RegExp("/" + kind + "/[0-9]+"))?.[0];
    expect(path).toBeTruthy();
    for (const prefix of ["", ...localizedLocales.map(locale => "/" + locale)]) {
      const url = prefix + path;
      const response = await request.get(url, { maxRedirects: 0 });
      expect(response.status(), url).toBe(200);
      const html = await response.text();
      expect(html).toContain('rel="canonical" href="https://www.brawl-o1.site' + url + '"');
      expect(html.match(/<link rel="alternate" hrefLang=/gi)?.length).toBe(10);
      expect(html).not.toMatch(/<meta name="robots"[^>]*noindex/);
      expect(html).toContain("<h1");
    }
    const unknown = await request.get("/fr/" + kind + "/999999999");
    expect(unknown.status()).toBe(404);
    expect(await unknown.text()).toMatch(/<meta name="robots"[^>]*noindex/);
  }
});

test("catalog guide remains accessible when live schedule requests fail", async ({ page, request }) => {
  await page.route("**/api/events", route => route.abort());
  for (const path of ["/events", "/fr/events"]) {
    const html = await (await request.get(path)).text();
    expect(html).toContain('id="rotation-guide"');
    await page.goto(path);
    const links = page.locator('section[aria-labelledby="rotation-guide"] li a');
    await expect(links).toHaveCount(6);
    await expect(page.locator('[data-testid="current-maps"] button')).toBeVisible();
    await links.first().click();
    await expect(page).toHaveURL(path === "/events" ? /\/maps\/\d+$/ : /\/fr\/maps\/\d+$/);
    await expect(page.locator("main h1")).toBeVisible();
  }
});
