import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import { getCommunityMemberMessages } from "../src/i18n/communityMemberMessages";
import { getCommunityGuestMessages } from "../src/i18n/communityGuestMessages";
import { locales, type Locale } from "../src/i18n/config";

const origin = "https://k09.test";
const postId = "11111111-1111-4111-8111-000000000001";
let script: string;
let css: string;

test.beforeAll(async () => {
  const { outputFiles } = await build({
    entryPoints: ["e2e/fixtures/community-member.tsx"], bundle: true, jsx: "automatic",
    outdir: "unused-k09-fixture", write: false, define: { "process.env": "{}" },
  });
  script = outputFiles.find(file => file.path.endsWith(".js"))!.text;
  css = outputFiles.find(file => file.path.endsWith(".css"))!.text;
});

async function open(page: Page, locale: Locale = "en", width = 390) {
  await page.setViewportSize({ width, height: 820 });
  await page.route(origin + "/fixture.js", route => route.fulfill({ contentType: "text/javascript", body: script }));
  await page.route(origin + "/fixture.css", route => route.fulfill({ contentType: "text/css", body: css }));
  await page.route(origin + "/avatar/*", route => route.fulfill({ status: 404 }));
  await page.route(origin + "/action/*", route => route.fulfill({ json: { status: "saved" } }));
  await page.route(url => url.origin === origin && url.pathname === "/", route => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}body{font:16px system-ui}main{display:grid;gap:12px;max-width:820px;margin:auto}nav{display:flex;gap:4px;flex-wrap:wrap}</style><link rel="stylesheet" href="/fixture.css"><main id="root"></main><script defer src="/fixture.js"></script>',
  }));
  await page.goto(origin + "/?locale=" + locale);
}

const editor = (page: Page) => page.getByRole("region", { name: "Edit profile" });
const activity = (page: Page) => page.getByRole("region", { name: "My activity" });

test("the public preview only displays opted-in fields and falls back on photo failure", async ({ page }) => {
  await open(page, "en", 360);
  const publicCard = page.getByRole("region", { name: "Community profile" });
  await expect(publicCard.getByRole("heading", { name: "Public fixture" })).toBeVisible();
  await expect(publicCard.locator("img")).toHaveCount(0);
  await expect(publicCard.getByText("P", { exact: true })).toBeVisible();
  expect(await publicCard.innerHTML()).not.toMatch(/private@example|oauthPhoto|login-only-id|example\.invalid/);
  const panel = editor(page);
  const preview = panel.getByRole("article");
  const visibility = panel.getByRole("group", { name: "Show on public profile" });
  const bio = visibility.getByRole("checkbox", { name: "Bio" });
  await expect(bio).not.toBeChecked();
  await expect(preview.getByText("Private bio")).toHaveCount(0);
  await bio.focus();
  await page.keyboard.press("Space");
  await expect(preview.getByText("Private bio")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(preview.getByText("Private bio")).toHaveCount(0);

  await panel.getByRole("combobox", { name: "Favorite brawler" }).selectOption("201");
  const favorite = visibility.getByRole("checkbox", { name: "Favorite brawler" });
  await expect(favorite).not.toBeChecked();
  await favorite.check();
  await expect(preview.getByText("Fixture Brawler")).toBeVisible();
  await panel.getByRole("combobox", { name: "Favorite brawler" }).selectOption("202");
  await expect(favorite).not.toBeChecked();
  await expect(preview.getByText("Fixture Brawler")).toHaveCount(0);

  const tag = visibility.getByRole("checkbox", { name: "Preferred player tag" });
  await tag.check();
  await expect(preview.getByText("#SYNTH123")).toBeVisible();
  await panel.getByRole("textbox", { name: "Preferred player tag" }).fill("#REPLACED");
  await expect(tag).not.toBeChecked();
  await expect(preview.getByText("#REPLACED")).toHaveCount(0);
  await panel.getByRole("button", { name: "Choose photo" }).click();
  await expect(panel.getByRole("button", { name: "Remove photo" })).toBeVisible();
  const photo = visibility.getByRole("checkbox", { name: "Profile photo" });
  await expect(photo).not.toBeChecked();
  await photo.check();
  await expect(photo).toBeChecked();
  await panel.getByRole("button", { name: "Choose photo" }).click();
  await expect(photo).not.toBeChecked();
  await panel.getByRole("button", { name: "Remove photo" }).click();
  await expect(visibility.getByRole("checkbox", { name: "Profile photo" })).toBeDisabled();
});

test("Korean composition, revision checks and duplicate saves preserve the same-account draft", async ({ page }) => {
  await open(page, "ko", 390);
  const copy = getCommunityMemberMessages("ko");
  const guest = getCommunityGuestMessages("ko");
  const panel = page.getByRole("region", { name: copy.edit });
  const input = panel.getByRole("textbox", { name: guest.alias });
  await input.fill("");
  await input.focus();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "ㅎ", selectionStart: 1, selectionEnd: 1 });
  await cdp.send("Input.imeSetComposition", { text: "한글닉", selectionStart: 3, selectionEnd: 3 });
  await cdp.send("Input.insertText", { text: "한글닉" });
  await expect(input).toHaveValue("한글닉");
  let release: () => void = () => undefined;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  let calls = 0;
  await page.route(origin + "/action/save", async route => {
    calls++;
    const payload = route.request().postDataJSON();
    expect(Object.keys(payload.draft).sort()).toEqual(["avatarId", "bio", "favoriteBrawlerId", "nickname", "playerTag"]);
    expect(payload.revision).toBe(4);
    expect(payload.draft.nickname).toBe("한글닉");
    expect(payload.visibility).toEqual({ bio: false, avatar: false, favoriteBrawler: false, playerTag: false });
    if (calls === 1) {
      await waiting;
      await route.fulfill({ status: 409, json: { error: "REVISION_CONFLICT" } });
    } else await route.fulfill({ json: { status: "saved" } });
  });
  const save = panel.getByRole("button", { name: guest.save });
  await save.evaluate((element: HTMLButtonElement) => { element.click(); element.click(); });
  await expect(save).toBeDisabled();
  release();
  await expect(panel.getByRole("alert")).toHaveText(copy.conflict);
  await expect(input).toHaveValue("한글닉");
  expect(calls).toBe(1);
  await save.click();
  await expect(panel.getByRole("status")).toHaveText(copy.saved);
});

test("posts, comments and bookmarks only link to confirmed public originals", async ({ page }) => {
  await open(page);
  const section = activity(page);
  const mine = section.getByRole("tab", { name: getCommunityMemberMessages("en").posts });
  await expect(section.getByRole("link", { name: "Public strategy" })).toHaveAttribute("href", "/en/community/" + postId);
  await expect(section.getByText("Own hidden post")).toBeVisible();
  await expect(section.getByRole("link", { name: "Own hidden post" })).toHaveCount(0);
  await section.getByRole("button", { name: "Load more" }).click();
  await expect(page.getByText("More requested")).toBeVisible();
  await mine.focus();
  await page.keyboard.press("ArrowRight");
  const comments = section.getByRole("tab", { name: "My comments" });
  await expect(comments).toBeFocused();
  await expect(mine).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  const commentsPanel = section.getByRole("tabpanel", { name: "My comments" });
  await expect(commentsPanel.getByText("My visible comment")).toBeVisible();
  await expect(commentsPanel.getByText("Do not surface this comment")).toHaveCount(0);
  await expect(commentsPanel.getByRole("link")).toHaveCount(1);
  await section.getByRole("tab", { name: "Bookmarks" }).click();
  await expect(section.getByRole("link")).toHaveCount(1);
  await expect(section.getByText("Do not show this bookmark")).toHaveCount(0);
});

test("unblocking on 404 clears the item and notification settings and read state work in-app", async ({ page }) => {
  await open(page, "en", 1280);
  const section = activity(page);
  await section.getByRole("tab", { name: "Blocked profiles" }).click();
  await page.route(origin + "/action/unblock", route => route.fulfill({ status: 404, json: { error: "NOT_FOUND" } }));
  await section.getByRole("button", { name: "Unblock Blocked fixture" }).click();
  await expect(section.getByText("Blocked fixture", { exact: true })).toHaveCount(0);
  await expect(section.getByText("Nothing here yet.")).toBeVisible();
  await section.getByRole("tab", { name: "Notifications" }).click();
  const noticePanel = section.getByRole("tabpanel", { name: "Notifications" });
  await expect(noticePanel.getByText("Unread 1", { exact: true })).toBeVisible();
  let attempts = 0;
  await page.route(origin + "/action/preferences", route => {
    expect(route.request().postDataJSON()).toEqual({ reply: true, notice: true });
    attempts++;
    return route.fulfill(attempts === 1 ? { status: 429, json: { error: "RATE_LIMITED" } } : { json: { status: "saved" } });
  });
  const setting = noticePanel.getByRole("checkbox", { name: "Announcements" });
  await setting.click();
  await expect(noticePanel.getByRole("alert")).toHaveText("Too many requests. Try again in a moment.");
  await expect(setting).not.toBeChecked();
  await setting.click();
  await expect(setting).toBeChecked();
  await noticePanel.getByRole("button", { name: "Mark as read" }).click();
  await expect(noticePanel.getByText("Unread 0", { exact: true })).toBeVisible();
  await expect(noticePanel.getByRole("button", { name: "Mark as read" })).toHaveCount(0);
  await expect(noticePanel.getByRole("link")).toHaveCount(1);
});

test("switching accounts discards private drafts, results and late responses", async ({ page }) => {
  await open(page);
  const panel = editor(page);
  const section = activity(page);
  const save = panel.getByRole("button", { name: getCommunityGuestMessages("en").save });
  await panel.getByRole("textbox", { name: "Bio" }).fill("Previous account draft");
  await section.getByRole("tab", { name: "Notifications" }).click();
  let release: () => void = () => undefined;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route(origin + "/action/save", async route => {
    await pending;
    await route.fulfill({ status: 409, json: { error: "REVISION_CONFLICT" } });
  });
  await save.click();
  await page.getByRole("button", { name: "Switch account" }).click();
  await expect(panel.getByRole("textbox")).toHaveCount(0);
  await expect(section.getByText("Unread 1", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Load account" }).click();
  await expect(panel.getByRole("textbox", { name: "Nickname" })).toHaveValue("Second account");
  await expect(panel.getByRole("textbox", { name: "Bio" })).toHaveValue("");
  release();
  await expect(page.locator("html")).toHaveAttribute("data-last-member-action", "save");
  await expect(panel.getByRole("alert")).toHaveCount(0);
  await expect(section.getByRole("link", { name: "Second account post" })).toBeVisible();
});

test("member views fit long labels in ten locales and three viewport sizes", async ({ page }) => {
  for (const [index, locale] of locales.entries()) {
    await open(page, locale, [360, 390, 1280][index % 3]);
    const copy = getCommunityMemberMessages(locale);
    const panel = page.getByRole("region", { name: copy.edit });
    await panel.getByRole("combobox", { name: copy.favorite }).selectOption("202");
    await panel.getByRole("group", { name: copy.visibility }).getByRole("checkbox", { name: copy.favorite }).check();
    await expect(panel.getByRole("article").getByText(/^SehrLangerBrawlerName/)).toBeVisible();
    const section = page.getByRole("region", { name: copy.activity });
    await section.getByRole("tab", { name: copy.notifications, exact: true }).click();
    await expect(section.getByRole("group", { name: copy.preferences })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
