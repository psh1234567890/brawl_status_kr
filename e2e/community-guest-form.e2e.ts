import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import { getCommunityGuestMessages } from "../src/i18n/communityGuestMessages";
import { getCommunityMessages } from "../src/i18n/communityMessages";
import { locales, localizedHref, type Locale } from "../src/i18n/config";
import { supportMessages } from "../src/i18n/supportMessages";

const origin = "https://k05.test";
const password = "test-only-guest-password";
const postId = "11111111-1111-4111-8111-111111111111";
const replyId = "33333333-3333-4333-8333-333333333333";
let javascript: string;
let css: string;

test.beforeAll(async () => {
  const result = await build({
    entryPoints: ["e2e/fixtures/community-guest.tsx"],
    bundle: true, jsx: "automatic", outdir: "unused-k05-fixture", write: false,
  });
  javascript = result.outputFiles.find(file => file.path.endsWith(".js"))!.text;
  css = result.outputFiles.find(file => file.path.endsWith(".css"))!.text;
});

async function open(page: Page, locale: Locale = "en", width = 390) {
  await page.setViewportSize({ width, height: 820 });
  await page.route(origin + "/fixture.js", route => route.fulfill({ contentType: "text/javascript", body: javascript }));
  await page.route(origin + "/fixture.css", route => route.fulfill({ contentType: "text/css", body: css }));
  await page.route(url => url.origin === origin && url.pathname === "/", route => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}body{font:16px system-ui}main{max-width:760px;margin:auto}nav{display:flex;gap:4px;flex-wrap:wrap}article{margin:10px 0}</style><link rel="stylesheet" href="/fixture.css"><main id="root"></main><script defer src="/fixture.js"></script>',
  }));
  await page.goto(origin + "/?locale=" + locale);
}

test("guest post requires consent and keeps the draft after an error", async ({ page }) => {
  await open(page, "ko", 360);
  const form = page.getByRole("form");
  const secret = form.locator("input[type=password]");
  const submit = form.getByRole("button", { name: getCommunityMessages("ko").submitPost });
  const title = form.getByRole("textbox", { name: "제목" });
  const body = form.getByRole("textbox", { name: "내용" });
  let calls = 0;
  await page.route(origin + "/guest", async route => {
    calls++;
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toEqual({
      kind: "post", locale: "ko", alias: "ㅇㅇ", title: "조합 질문", category: "question", body: "추천 부탁해요",
      password, acceptRules: true,
    });
    await route.fulfill(calls === 1 ? { status: 400, json: { error: "UNSAFE_CONTENT" } }
      : { status: 201, json: { id: postId, status: "published" } });
  });
  await expect(form.locator('[name="alias"]')).toHaveValue("ㅇㅇ");
  await expect(form.locator('input[type=file]')).toHaveCount(0);
  await expect(secret).not.toHaveAttribute("name");
  await title.fill("조합 질문");
  await body.fill("추천 부탁해요");
  await secret.fill(password);
  await form.getByRole("combobox").selectOption("question");
  await submit.click();
  await expect(form.getByRole("alert")).toHaveText(getCommunityGuestMessages("ko").agreement);
  await expect(form.getByRole("checkbox")).toBeFocused();
  expect(calls).toBe(0);
  await page.keyboard.press("Space");
  await submit.click();
  await expect(form.getByRole("alert")).toHaveText(getCommunityGuestMessages("ko").unsafe);
  await expect(body).toHaveValue("추천 부탁해요");
  await expect(secret).toHaveValue(password);
  await submit.click();
  await expect(page.getByText("published", { exact: true })).toBeVisible();
  await expect(secret).toHaveValue("");
  expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }))).toEqual({ local: 0, session: 0 });
  expect(page.url()).toBe(origin + "/?locale=ko");
});

test("guest comment and reply send the right parent and clear secrets on target change or cancel", async ({ page }) => {
  await open(page, "en", 390);
  const form = page.getByRole("form");
  const secret = form.locator("input[type=password]");
  const observed: unknown[] = [];
  await page.route(origin + "/guest", route => {
    const { password: supplied, ...payload } = route.request().postDataJSON();
    expect(supplied).toBe(password);
    observed.push(payload);
    return route.fulfill({ status: 201, json: { id: postId, status: "published" } });
  });
  await page.getByRole("button", { name: "comment", exact: true }).click();
  await secret.fill(password);
  await form.locator("textarea").fill("A comment");
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Post comment" }).click();
  await expect(page.getByText("published", { exact: true })).toBeVisible();
  await expect(secret).toHaveValue("");
  await page.getByRole("button", { name: "reply", exact: true }).click();
  await secret.fill(password);
  await form.locator("textarea").fill("Draft for a different comment");
  await page.getByRole("button", { name: "other reply", exact: true }).click();
  await expect(secret).toHaveValue("");
  await expect(form.locator("textarea")).toHaveValue("");
  await secret.fill(password);
  await form.locator("textarea").fill("A reply");
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Write a reply" }).click();
  await expect(page.getByText("published", { exact: true })).toBeVisible();
  expect(observed).toEqual([
    { kind: "comment", postId, alias: "ㅇㅇ", body: "A comment", acceptRules: true },
    { kind: "comment", postId, replyTo: replyId, alias: "ㅇㅇ", body: "A reply", acceptRules: true },
  ]);
  await secret.fill(password);
  await form.getByRole("button", { name: "Cancel" }).click();
  await expect(secret).toHaveValue("");
});

test("guest edit and withdrawal respect revision and busy state", async ({ page }) => {
  await open(page, "en", 1280);
  const form = page.getByRole("form");
  const secret = form.locator("input[type=password]");
  const guest = page.getByRole("article", { name: "Guest entry" });
  let respond: () => void = () => undefined;
  const pending = new Promise<void>(resolve => { respond = resolve; });
  let edits = 0;
  await page.route(origin + "/guest", async route => {
    const { password: supplied, ...payload } = route.request().postDataJSON();
    expect(supplied).toBe(password);
    if (route.request().method() === "PATCH") {
      edits++;
      expect(payload).toEqual({ kind: "post", id: postId, revision: 4, title: "Original title", body: "Updated body", acceptRules: true });
      await pending;
      await route.fulfill({ status: 409, json: { error: "REVIEW_CONFLICT" } });
    } else {
      expect(route.request().method()).toBe("DELETE");
      expect(payload).toEqual({ kind: "post", id: postId, revision: 4 });
      await route.fulfill({ json: { status: "withdrawn" } });
    }
  });
  await guest.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(secret).toHaveValue("");
  await expect(form.locator("textarea")).toHaveValue("Original body");
  await expect(form.locator('[name="alias"], select')).toHaveCount(0);
  await secret.fill(password);
  await form.locator("textarea").fill("Updated body");
  await form.getByRole("checkbox").check();
  const save = form.getByRole("button", { name: "Save changes" });
  await save.click();
  await expect(save).toBeDisabled();
  await expect(form.getByRole("button", { name: "Cancel" })).toBeDisabled();
  respond();
  await expect(form.getByRole("alert")).toHaveText(getCommunityGuestMessages("en").conflict);
  await expect(form.locator("textarea")).toHaveValue("Updated body");
  expect(edits).toBe(1);
  await guest.getByRole("button", { name: "Withdraw", exact: true }).click();
  await expect(form.getByText(getCommunityGuestMessages("en").withdrawnNotice)).toBeVisible();
  await expect(form.locator("textarea")).toHaveCount(0);
  await expect(secret).toHaveValue("");
  await secret.fill(password);
  await form.getByRole("button", { name: "Withdraw", exact: true }).click();
  await expect(page.getByText("withdrawn", { exact: true })).toBeVisible();
  await expect(secret).toHaveValue("");
});

test("report, thread block and moderation status handle keyboard and errors", async ({ page }) => {
  await open(page);
  const guest = page.getByRole("article", { name: "Guest entry" });
  const block = guest.getByRole("button", { name: "Block author in this thread" });
  await block.focus();
  const toggle = await block.evaluateHandle(button => button);
  await page.keyboard.press("Enter");
  await expect(guest.getByText("Public guest content.")).toHaveCount(0);
  const unblock = guest.getByRole("button", { name: "Unblock in this thread" });
  await expect(unblock).toBeFocused();
  expect(await unblock.evaluate((button, original) => button === original, toggle)).toBe(true);
  await page.keyboard.press("Enter");
  await expect(block).toBeFocused();
  expect(await block.evaluate((button, original) => button === original, toggle)).toBe(true);
  await toggle.dispose();
  await expect(guest.getByText("Public guest content.")).toBeVisible();

  const trigger = guest.getByRole("button", { name: "Report", exact: true });
  const dialog = page.getByRole("dialog", { name: "Report" });
  await trigger.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  let calls = 0;
  await page.route(origin + "/report", route => {
    calls++;
    expect(route.request().postDataJSON()).toEqual({ kind: "post", id: postId, reason: "privacy" });
    return route.fulfill(calls === 1 ? { status: 429, json: { error: "RATE_LIMITED" } } : { json: { status: "received" } });
  });
  await trigger.click();
  await dialog.getByRole("combobox").selectOption("privacy");
  await dialog.getByRole("button", { name: "Report", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText(getCommunityGuestMessages("en").rateLimited);
  await expect(dialog.getByRole("combobox")).toHaveValue("privacy");
  await dialog.getByRole("button", { name: "Report", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(guest.getByRole("status")).toHaveText("Report received.");
  await expect(guest.getByRole("status")).toBeFocused();

  const moderated = page.getByRole("article", { name: "Moderated entry" });
  await expect(moderated.getByText("Hidden")).toBeVisible();
  await expect(moderated.getByRole("button")).toHaveCount(0);
  const member = page.getByRole("article", { name: "Member entry" });
  await expect(member.getByText("Existing member content.")).toBeVisible();
  await expect(member.getByText("Guest")).toHaveCount(0);
  await expect(member.getByRole("button")).toHaveCount(0);
});

test("all ten locales render the form and report dialog without horizontal overflow", async ({ page }) => {
  for (const [index, locale] of locales.entries()) {
    const width = [360, 390, 1280][index % 3];
    await open(page, locale, width);
    const copy = getCommunityGuestMessages(locale);
    const form = page.getByRole("form");
    await expect(form.getByText(copy.publicNotice, { exact: true })).toBeVisible();
    await expect(form.getByRole("checkbox")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("article", { name: "Guest entry" }).getByRole("button", { name: copy.report, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: copy.report });
    await expect(dialog.getByRole("combobox", { name: copy.reason })).toBeVisible();
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  }
});

test("failed reports offer localized help without submitting again", async ({ page }) => {
  for (const locale of ["ko", "en"] as const) {
    await open(page, locale, 320);
    const copy = getCommunityGuestMessages(locale);
    let requests = 0;
    const reportUrl = origin + "/report";
    await page.route(reportUrl, route => {
      requests++;
      return route.fulfill({ status: 503, json: { error: "COMMUNITY_UNAVAILABLE" } });
    });

    const helpPath = localizedHref(locale, "/contact");
    await page.route(origin + helpPath, route => route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><main id="report"></main>',
    }));
    const entry = page.getByRole("article", { name: "Guest entry" });
    await entry.getByRole("button", { name: copy.report, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: copy.report });
    await expect(dialog.getByRole("link")).toHaveCount(0);
    await dialog.getByRole("button", { name: copy.report, exact: true }).click();
    await expect(dialog.getByRole("alert")).toHaveText(copy.unavailable);
    const link = dialog.getByRole("link", { name: supportMessages[locale].reportHelp });
    await expect(link).toHaveAttribute("href", helpPath + "#report");
    expect(Math.round((await link.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
    await link.click();
    await expect(page).toHaveURL(origin + helpPath + "#report");
    expect(requests).toBe(1);
    await page.unroute(reportUrl);
  }
});
