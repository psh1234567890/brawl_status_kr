import { randomUUID } from "node:crypto";
import { test, expect } from "./fixtures/auth";
import { Pool } from "pg";
import { getCommunityGuestMessages } from "../src/i18n/communityGuestMessages";
import { getCommunityMessages } from "../src/i18n/communityMessages";

// Use a fresh loopback database for this suite. The API quota test has its own IP budget.
const url = process.env.DATABASE_URL;
test.skip(!url || process.env.COMMUNITY_GUEST_WRITES !== "1" || process.env.COMMUNITY_GUEST_UI_TEST !== "1");
if (url && (!["127.0.0.1","localhost","[::1]"].includes(new URL(url).hostname) || !new URL(url).pathname.endsWith("_test"))) {
  throw new Error("Disposable database required");
}

test("anonymous author publishes, replies, reports, edits and withdraws with the live local API", async ({ page, context, baseURL }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 360, height: 780 });
  await context.addCookies([{ name: "brawl-locale", value: "ko", url: baseURL! }]);
  const pool = new Pool({ connectionString: url, max: 1 });
  const copy = getCommunityGuestMessages("ko");
  const board = getCommunityMessages("ko");
  const password = randomUUID();
  const suffix = randomUUID().slice(0, 6);
  const title = "맵 추천 " + suffix;
  const original = "어떤 조합이 좋나요 " + suffix;
  const comment = "이 조합 추천 " + suffix;
  const reply = "고마워요 " + suffix;
  const updated = "수정한 질문 " + suffix;
  const form = page.getByRole("form");
  let id: string | undefined;
  const methods: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/api/community/guest") methods.push(request.method());
  });
  async function fill(text: string, secret = password) {
    await form.locator("input[type=password]").fill(secret);
    await form.locator("textarea").fill(text);
    await form.getByRole("checkbox").check();
  }
  async function send() {
    const wait = page.waitForResponse(r => new URL(r.url()).pathname === "/api/community/guest");
    await form.locator("button[type=submit]").click();
    return wait;
  }
  try {
    await page.goto("/community/new");
    await expect(form.locator("input[name=alias]")).toHaveValue("ㅇㅇ");
    await expect(page.locator("input[type=file]")).toHaveCount(0);
    await form.locator("input[name=title]").fill(title);
    await form.locator("select").selectOption("question");
    await fill(original);
    const response = await send();
    expect(response.status()).toBe(201);
    id = (await response.json()).id;
    await expect(page).toHaveURL(baseURL + "/community/" + id);
    const article = page.getByRole("article").filter({ hasText: title });
    await expect(article.getByText(original, { exact: true })).toBeVisible();
    await fill(comment);
    expect((await send()).status()).toBe(201);
    const root = page.getByRole("article").filter({ hasText: comment });
    await root.getByRole("button", { name: copy.reply }).click();
    await fill(reply);
    expect((await send()).status()).toBe(201);
    const child = page.getByRole("article").filter({ hasText: reply });
    await expect(child).toBeVisible();
    await expect(child.getByRole("button", { name: copy.reply })).toHaveCount(0);
    await child.getByRole("button", { name: copy.report, exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox").selectOption("privacy");
    await dialog.getByRole("button", { name: copy.report }).click();
    await expect(child.getByText(copy.received)).toBeVisible();
    await article.getByRole("button", { name: copy.edit, exact: true }).click();
    await expect(form.locator("textarea")).toHaveValue(original);
    await fill(updated, randomUUID());
    expect((await send()).status()).toBe(404);
    await expect(form.getByRole("alert")).toHaveText(copy.notFound);
    await expect(form.locator("textarea")).toHaveValue(updated);
    await form.locator("input[type=password]").fill(password);
    expect((await send()).status()).toBe(200);
    await expect(article.getByText(updated, { exact: true })).toBeVisible();
    await expect(form.locator("input[type=password]")).toHaveValue("");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.evaluate(key => [location.href, JSON.stringify(localStorage), JSON.stringify(sessionStorage)]
      .some(value => value.includes(key)), password)).toBe(false);
    await article.getByRole("button", { name: board.withdraw, exact: true }).click();
    await form.locator("input[type=password]").fill(password);
    expect((await send()).status()).toBe(200);
    await expect(page).toHaveURL(baseURL + "/community");
    await expect(page.getByText(title)).toHaveCount(0);
    expect((await context.request.get("/api/community/posts/" + id)).status()).toBe(404);
    expect(methods).toEqual(["POST", "POST", "POST", "PATCH", "PATCH", "DELETE"]);
    const result = await pool.query("SELECT status, category, review_revision FROM community_posts WHERE id=$1", [id]);
    expect(result.rows).toEqual([{ status: "withdrawn", category: "question", review_revision: 2 }]);
  } finally {
    try {
      if (id) await pool.query("DELETE FROM community_posts WHERE id=$1 AND author_id IS NULL AND title=$2", [id,title]);
    } finally { await pool.end(); }
  }
});

test("members can reply to a guest but never receive guest ownership controls", async ({ page, context, browser, syntheticAccount, baseURL }) => {
  const pool = new Pool({ connectionString: url, max: 1 });
  const visitor = await browser.newContext({ baseURL });
  const key = randomUUID().slice(0, 6);
  const password = randomUUID();
  const headers = { Origin: baseURL! };
  const title = "Guest " + key;
  const root = "Comment " + key;
  const responseText = "Member reply " + key;
  const labels = getCommunityGuestMessages("en");
  const board = getCommunityMessages("en");
  let id: string | undefined;
  try {
    const publish = async (input: object) => {
      const response = await visitor.request.post("/api/community/guest", { headers, data: { password, acceptRules: true, ...input } });
      expect(response.status()).toBe(201);
      return (await response.json()).id as string;
    };
    id = await publish({ kind: "post", locale: "en", title, body: "Question " + key });
    const replyTo = await publish({ kind: "comment", postId: id, body: root });
    await page.goto("/en/community/" + id);
    const parent = page.getByRole("article").filter({ hasText: root });
    await parent.getByRole("button", { name: labels.reply, exact: true }).click();
    await expect(page.locator("input[type=password]")).toHaveCount(0);
    await expect(parent.getByRole("button", { name: labels.edit, exact: true })).toHaveCount(0);
    await parent.locator("textarea[name=body]").fill(responseText);
    await parent.getByRole("button", { name: board.submitComment, exact: true }).click();
    await expect(page.getByText(responseText, { exact: true })).toBeVisible();
    const { rows } = await pool.query("SELECT author_id, reply_to FROM community_comments WHERE post_id=$1 AND body=$2", [id,responseText]);
    expect(rows).toEqual([{ author_id: syntheticAccount.userId, reply_to: replyTo }]);
    await pool.query("UPDATE auth_users SET onboarding_completed_at=NULL WHERE id=$1", [syntheticAccount.userId]);
    await page.goto("/en/community/new");
    await expect(page.getByRole("link", { name: board.onboarding, exact: true })).toBeVisible();
    await expect(page.locator("input[type=password],input[name=title]")).toHaveCount(0);
    const blocked = await context.request.post("/api/community/guest", { headers, data: {} });
    expect(blocked.status()).toBe(403);
  } finally {
    await visitor.close();
    try {
      if (id) await pool.query("DELETE FROM community_posts WHERE id=$1 AND author_id IS NULL AND title=$2", [id,title]);
    } finally { await pool.end(); }
  }
});

test("session change discards guest credentials and does not fall back to guest on account errors", async ({ page }) => {
  const board = getCommunityMessages("en");
  let status = 200;
  await page.route("**/api/account", route => route.fulfill({ status, json: status === 200
    ? { state: "guest", communityGuestEnabled: true, syncEnabled: false } : { error: "ACCOUNT_UNAVAILABLE" } }));
  await page.goto("/en/community/new");
  const password = page.locator("input[type=password]");
  await password.fill(randomUUID());
  status = 503;
  await page.evaluate(() => window.dispatchEvent(new Event("brawlStatusAccountSessionChanged")));
  await expect(page.getByText(board.loginNotice, { exact: true })).toBeVisible();
  await expect(password).toHaveCount(0);
  status = 200;
  await page.evaluate(() => window.dispatchEvent(new Event("brawlStatusAccountSessionChanged")));
  await expect(password).toHaveValue("");
});
