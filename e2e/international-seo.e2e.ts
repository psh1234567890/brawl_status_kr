import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { isLocalizedPath, localeAlternates, locales, localizedHref, localizedLocales, numberLocales, stripLocalePrefix } from "../src/i18n/config";
import { getComparisonMessages } from "../src/i18n/playerComparisonMessages";

test("every public sitemap URL and its language links agree with the rendered page", async ({ request, baseURL }) => {
  test.setTimeout(90_000);
  const site = "https://www.brawl-o1.site";
  // Read local static artifacts directly. Only request dynamic pages from the local test server.
  expect(new URL(baseURL!).hostname).toMatch(/^(localhost|127\.0\.0\.1)$/);
  const xml = await (await request.get("/sitemap.xml")).text();
  const entries = Array.from(xml.matchAll(/<url>([\s\S]*?)<\/url>/g), match => match[1]);
  const urls = new Set(entries.map(entry => entry.match(/<loc>([^<]+)<\/loc>/)?.[1]));
  expect(urls.size).toBe(entries.length);
  expect(urls.has(site)).toBe(true);
  const links = (source: string) => Array.from(
    source.matchAll(/<(?:xhtml:)?link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/gi),
    match => match[1] + "=" + match[2],
  ).sort().join("\n");
  const issues: string[] = [];
  for (const entry of entries) {
    const url = entry.match(/<loc>([^<]+)<\/loc>/)?.[1];
    if (!url || new URL(url).origin !== site) throw new Error("Missing or invalid sitemap URL");
    const path = new URL(url).pathname;
    const base = stripLocalePrefix(path);
    if (!isLocalizedPath(base) || /^\/(account|community)(\/|$)/.test(base) || /[?#%]/.test(url)) {
      throw new Error("Unexpected sitemap path " + path);
    }
    const expected = Object.entries(localeAlternates(base)).map(([lang, href]) => {
      const target = site + (href === "/" ? "" : href);
      if (!urls.has(target)) throw new Error("Missing alternate " + target);
      return lang + "=" + target;
    }).sort().join("\n");
    if (links(entry) !== expected) issues.push(path + " XML alternates");
    let html: string;
    if (base === "/compare" || base === "/status") {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status(), path).toBe(200);
      expect(response.headers()["x-robots-tag"] ?? "").not.toMatch(/noindex/i);
      html = await response.text();
    } else {
      html = await readFile(".next/server/app" + (path === "/" ? "/index" : path) + ".html", "utf8");
    }
    if (links(html) !== expected) issues.push(path + " HTML alternates");
    const canonicals = Array.from(html.matchAll(/<link rel="canonical" href="([^"]+)"/g));
    if (canonicals.length !== 1 || canonicals[0][1] !== url) issues.push(path + " canonical");
    if (/<meta name="(?:robots|googlebot)"[^>]*noindex/i.test(html)) issues.push(path + " noindex");
  }
  expect(issues).toEqual([]);
});

test("account, admin and composer pages keep their noindex directives", async ({ request }) => {
  for (const path of ["/account", "/en/account", "/admin/usage", "/community/new", "/ja/community/new"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect([200, 401, 403, 404], path).toContain(response.status());
    if (response.status() === 200) {
      expect(await response.text(), path).toMatch(/<meta name="robots"[^>]*noindex/i);
    }
  }
});

test("brawler filters precede a single summary row at 320px in every language", async ({ page, baseURL }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === baseURL && !url.pathname.startsWith("/api/") ? route.continue() : route.abort();
  });
  for (const locale of locales) {
    await page.goto(localizedHref(locale, "/brawlers"), { waitUntil: "domcontentloaded" });
    const search = page.locator("#brawler-search");
    const filters = page.locator("#brawler-class-filter");
    const summary = page.locator("[data-brawler-summary]");
    await expect(search).toBeInViewport({ ratio: 1 });
    await expect(filters).toBeInViewport({ ratio: 1 });
    const cards = await summary.locator(":scope > div").evaluateAll(items =>
      items.map(item => ({ top: item.getBoundingClientRect().top, overflow: item.scrollWidth > item.clientWidth })),
    );
    expect(cards, locale).toHaveLength(3);
    expect(cards.every(card => card.top === cards[0].top && !card.overflow), locale).toBe(true);
    const filter = (await filters.boundingBox())!;
    expect(cards[0].top, locale).toBeGreaterThanOrEqual(filter.y + filter.height);
    const row = (await summary.boundingBox())!;
    expect((await page.locator("main article").first().boundingBox())!.y, locale).toBeGreaterThanOrEqual(row.y + row.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), locale).toBeLessThanOrEqual(320);
  }
});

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

  // The page language and JSON-LD must be testable without a live game API key.
  await page.route("**/api/events", route => route.fulfill({
    json: { active: [], upcoming: [], fetchedAt: new Date().toISOString() },
  }));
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
