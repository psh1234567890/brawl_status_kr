import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import { getCommunityShareMessages } from "../src/i18n/communityShareMessages";
import { getCommunityMessages } from "../src/i18n/communityMessages";
import { locales, type Locale } from "../src/i18n/config";

const origin = "https://k08.test";
let javascript: string;
let css: string;

test.beforeAll(async () => {
  const { outputFiles } = await build({
    entryPoints: ["e2e/fixtures/community-share.tsx"],
    bundle: true, jsx: "automatic", outdir: "unused-k08-fixture", write: false,
  });
  javascript = outputFiles.find(file => file.path.endsWith(".js"))!.text;
  css = outputFiles.find(file => file.path.endsWith(".css"))!.text;
});

async function open(page: Page, locale: Locale = "en", width = 390) {
  await page.setViewportSize({ width, height: 820 });
  await page.route(origin + "/fixture.js", route => route.fulfill({ contentType: "text/javascript", body: javascript }));
  await page.route(origin + "/fixture.css", route => route.fulfill({ contentType: "text/css", body: css }));
  await page.route(origin + "/action/*", route => route.fulfill({ json: { status: "saved" } }));
  await page.route(url => url.origin === origin && url.pathname === "/", route => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}body{font:16px system-ui}main{max-width:720px;margin:auto}nav{display:flex;gap:4px;flex-wrap:wrap;margin-bottom:12px}</style><link rel="stylesheet" href="/fixture.css"><main id="root"></main><script defer src="/fixture.js"></script>',
  }));
  await page.goto(origin + "/?locale=" + locale);
}

const controls = (page: Page) => page.getByRole("region", { name: "Share preview" });
const attachedAt = "2026-12-26T05:00:00.000Z";

test("every card kind shows its allowed fields, with a separate latest-record action", async ({ page }) => {
  await open(page, "en", 1280);
  for (const [kind, title, values] of [
    ["profile", "Player record", ["12,345", "91"]],
    ["battle", "Battle record", ["Crystal Cavern", "Demo Brawler"]],
    ["map", "Map", ["Crystal Cavern", "Private demo mode"]],
    ["brawler", "Brawler", ["Demo Brawler"]],
    ["team", "Three-brawler team", ["First Brawler, Second Brawler, and Third Brawler"]],
    ["build", "Equipment build", ["Demo Gadget", "Demo Star Power", "Shield Gear"]],
  ] as const) {
    await page.getByRole("button", { name: "Show " + kind, exact: true }).click();
    const card = controls(page).getByRole("article", { name: title, exact: true });
    await expect(card.locator("time")).toHaveAttribute("datetime", attachedAt);
    await expect(card.locator("time")).toHaveText(/UTC$/);
    for (const value of values) await expect(card.getByText(value)).toBeVisible();
  }
  await page.getByRole("button", { name: "Show profile" }).click();
  const profile = controls(page).getByRole("article", { name: "Player record", exact: true });
  await controls(page).getByRole("button", { name: "View latest record" }).click();
  await expect(page.getByText("Latest record opened")).toBeVisible();
  await expect(profile.locator("time")).toHaveAttribute("datetime", attachedAt);
  await expect(profile.getByText("12,345")).toBeVisible();
  await page.getByRole("button", { name: "Show published subset" }).click();
  const partial = controls(page).getByRole("article", { name: "Battle record" });
  await expect(partial.getByText("Crystal Cavern")).toBeVisible();
  await expect(controls(page).getByRole("checkbox")).toHaveCount(1);
  await expect(partial.getByText("Demo Brawler")).toHaveCount(0);
  await expect(controls(page).getByText(/private participant|secret-session-token|private-match-id/i)).toHaveCount(0);
});

test("only selected safe values reach attachment, image, public link and community actions", async ({ page }) => {
  await open(page, "en", 360);
  const section = controls(page);
  const card = section.getByRole("article");
  const copy = section.getByRole("button", { name: "Copy link" });
  await expect(copy).toHaveCount(0);
  await page.getByRole("button", { name: "Confirm public link" }).click();
  await expect(copy).toBeVisible();
  const map = section.getByRole("checkbox", { name: "Map", exact: true });
  const delta = section.getByRole("checkbox", { name: "Trophy change" });
  await delta.focus();
  await page.keyboard.press("Space");
  await expect(card.getByText("+8", { exact: true })).toBeVisible();
  await expect(copy).toHaveCount(0);
  await page.keyboard.press("Space");
  await expect(copy).toBeVisible();
  await expect(card.getByText("Private demo mode")).toHaveCount(0);
  const names = ["attach", "image", "copy", "share"];
  const sent: string[] = [];
  await page.route(origin + "/action/*", route => {
    const name = route.request().url().split("/").at(-1)!;
    const data = route.request().postDataJSON();
    expect(Object.keys(data).sort()).toEqual(["capturedAt", "fields", "kind", "locale", "preview"]);
    expect(data.fields).toEqual({ mapId: 101, brawlerId: 201 });
    expect(data.capturedAt).toBe(attachedAt);
    expect(data.preview.rows.map((row: { field: string }) => row.field).sort()).toEqual(["brawlerId", "mapId"]);
    expect(data.preview.alt).toContain("Crystal Cavern");
    expect(data.preview.alt).not.toMatch(/trophy|private|#SECRET123|external\.invalid/i);
    expect(JSON.stringify(data)).not.toMatch(/private participant|private demo mode|secret-session-token|private-match-id|external\.invalid/i);
    sent.push(name);
    return route.fulfill({ json: { status: "saved" } });
  });
  for (const [button, feedback] of [
    ["Attach", "Card attached."], ["Save image", "Image saved."], ["Copy link", "Link copied."],
    ["Share to community", "Ready to share to the community."],
  ] as const) {
    await section.getByRole("button", { name: button, exact: true }).click();
    await expect(section.getByRole("status")).toHaveText(feedback);
  }
  expect(sent).toEqual(names);
  await map.uncheck();
  await section.getByRole("checkbox", { name: "Brawler", exact: true }).uncheck();
  await expect(card.getByText("Select fields to share.")).toBeVisible();
  await expect(section.getByRole("button", { name: "Attach", exact: true })).toBeDisabled();
  await expect(copy).toHaveCount(0);
});

test("image failure preserves choices and overlapping save clicks only trigger one action", async ({ page }) => {
  await open(page);
  const section = controls(page);
  const image = section.getByRole("button", { name: "Save image" });
  const attach = section.getByRole("button", { name: "Attach", exact: true });
  let calls = 0;
  let release: () => void = () => undefined;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route(origin + "/action/image", async route => {
    calls++;
    if (calls === 1) {
      await pending;
      await route.fulfill({ status: 503, json: { error: "IMAGE_FAILED" } });
      return;
    }
    await route.fulfill({ json: { status: "saved" } });
  });
  await image.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  await expect(image).toBeDisabled();
  await expect(attach).toBeDisabled();
  await expect(section.getByRole("checkbox", { name: "Map", exact: true })).toBeDisabled();
  release();
  await expect(section.getByRole("alert")).toHaveText("Could not save the image.");
  expect(calls).toBe(1);
  await expect(section.getByRole("checkbox", { name: "Map", exact: true })).toBeChecked();
  await image.click();
  await expect(section.getByRole("status")).toHaveText("Image saved.");
  await section.getByRole("button", { name: "Remove attachment" }).click();
  await expect(section.getByRole("status")).toHaveText("Attachment removed.");
  await page.getByRole("button", { name: "Disconnect actions" }).click();
  await expect(section.getByRole("button")).toHaveCount(0);
  await expect(section.getByRole("checkbox")).toHaveCount(0);
});

test("an account change clears the previous snapshot and ignores late visibility errors", async ({ page }) => {
  await open(page);
  const section = controls(page);
  let release: () => void = () => undefined;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route(origin + "/action/attach", async route => {
    await pending;
    await route.fulfill({ status: 404, json: { error: "NOT_FOUND" } });
  });
  await section.getByRole("button", { name: "Attach", exact: true }).click();
  await page.getByRole("button", { name: "Switch account" }).click();
  await expect(section.getByRole("article")).toHaveCount(0);
  await expect(section.getByRole("status")).toHaveText(getCommunityMessages("en").loading);
  await page.getByRole("button", { name: "Load new account" }).click();
  await expect(section.getByRole("article", { name: "Player record" })).toBeVisible();
  release();
  await expect(page.locator("html")).toHaveAttribute("data-fixture-response", "attach");
  await expect(section.getByRole("article", { name: "Player record" })).toBeVisible();
  await expect(page.getByText("Current card removed")).toHaveCount(0);

  await section.getByRole("button", { name: "Attach", exact: true }).click();
  await expect(section.getByRole("alert")).toHaveText("This share card is no longer available.");
  await expect(section.getByRole("article")).toHaveCount(0);
  await expect(page.getByText("Current card removed")).toBeVisible();
});

test("account, permission, size and temporary errors provide the intended recovery", async ({ page }) => {
  await open(page);
  const section = controls(page);
  const attach = section.getByRole("button", { name: "Attach", exact: true });
  const cases = [
    [400, "INVALID_BODY", "Check the information you want to share."],
    [403, "FORBIDDEN", "You do not have permission for this card."],
    [413, "TOO_LARGE", "This attachment exceeds the size limit."],
    [429, "RATE_LIMITED", "Too many requests. Try again in a moment."],
    [503, "COMMUNITY_UNAVAILABLE", "Could not complete the request. Try again in a moment."],
    [428, "ONBOARDING_REQUIRED", getCommunityMessages("en").onboarding],
  ] as const;
  let index = 0;
  await page.route(origin + "/action/attach", route => {
    const [status, error] = cases[index++];
    return route.fulfill({ status, json: { error } });
  });
  for (const [status, , message] of cases) {
    await attach.click();
    await expect(section.getByRole("alert")).toHaveText(message);
    await expect(section.getByRole("checkbox", { name: "Map", exact: true })).toBeChecked();
    if (status === 503) {
      await section.getByRole("button", { name: "Try again" }).click();
      await expect(page.getByText("Retry requested")).toBeVisible();
    }
  }
  await expect(attach).toBeDisabled();
  await section.getByRole("button", { name: getCommunityMessages("en").onboarding }).click();
  await expect(page.getByText("ONBOARDING_REQUIRED", { exact: true })).toBeVisible();
});

test("all ten locales fit equipment builds and long field labels", async ({ page }) => {
  for (const [index, locale] of locales.entries()) {
    await open(page, locale, [360, 390, 1280][index % 3]);
    const copy = getCommunityShareMessages(locale);
    const section = page.getByRole("region", { name: copy.preview });
    await page.getByRole("button", { name: "Show build" }).click();
    await expect(section.getByRole("article", { name: copy.build })).toBeVisible();
    await expect(section.getByRole("button", { name: copy.image })).toBeVisible();
    await expect(section.getByRole("button", { name: copy.share })).toBeVisible();
    expect(await section.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
