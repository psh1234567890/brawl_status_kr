import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "./fixtures/auth";

const connectionString = process.env.DATABASE_URL;
test.skip(!connectionString, "Requires a disposable community database");
if (connectionString) {
  const db = new URL(connectionString);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(db.hostname) || !db.pathname.endsWith("_test")) throw new Error("Local test databases only");
}

test("guest endpoint defaults to closed", async ({ request }) => {
  test.skip(process.env.COMMUNITY_GUEST_WRITES === "1");
  expect((await request.post("/api/community/guest",{data:{}})).status()).toBe(404);
  if (process.env.COMMUNITY_REPORTS_ENABLED !== "1") {
    expect((await request.post("/api/community/report",{data:{}})).status()).toBe(404);
  }
});

test("guest permissions, thread aliases, reports, member boundaries and withdrawal", async ({ browser, context, syntheticAccount }, info) => {
  test.skip(process.env.COMMUNITY_GUEST_WRITES !== "1");
  const origin = String(info.project.use.baseURL);
  const guest = await browser.newContext({ baseURL: origin });
  const pool = new Pool({ connectionString, max: 1 });
  const ids: string[] = [];
  const headers = { Origin: origin };
  const path = "/api/community/guest";
  const password = randomUUID();
  // Keep random test labels below the eight-digit contact filter.
  const tag = randomUUID().slice(0, 6);
  const post = { password, kind: "post", alias: "ㅇㅇ", locale: "ko", category: "question",
    title: "질문 " + tag, body: "조합 " + tag, acceptRules: true };
  const send = (data: object, method = "POST") => guest.request.fetch(path, { method, headers, data });
  const read = (id: string) => guest.request.get("/api/community/posts/" + id);
  const create = async (data: typeof post) => {
    const response = await send(data);
    expect(response.status(), response.ok() ? "" : (await response.json()).error).toBe(201);
    expect(response.headers()["cache-control"]).toContain("no-store");
    const { id } = await response.json();
    ids.push(id);
    return id;
  };
  try {
    expect(syntheticAccount.userId).toBeTruthy();
    expect((await context.request.post(path, { headers, data: post })).status()).toBe(403);
    expect((await guest.request.post(path, { headers: { Origin: "https://other.invalid" }, data: post })).status()).toBe(403);
    const id = await create(post);
    expect((await send(post)).status()).toBe(429);
    const other = await create({ ...post, body: "별도 " + tag });
    const comment = { password, kind: "comment", postId: id, body: "댓글 " + tag, acceptRules: true };
    const root = await send(comment);
    expect(root.status()).toBe(201);
    const replyTo = (await root.json()).id;
    const reply = await send({ ...comment, body: "답글 " + tag, replyTo });
    expect(reply.status()).toBe(201);
    expect((await send({ ...comment, postId: other, body: "다른 글", replyTo })).status()).toBe(404);
    expect((await send({ ...comment, body: "중첩", replyTo: (await reply.json()).id })).status()).toBe(404);
    const view = await (await read(id)).json();
    expect(view.post).toMatchObject({ authorType: "guest", isOwner: false, category: "question", commentCount: 2 });
    expect(view.comments[0]).toMatchObject({ alias: view.post.alias, replyTo });
    expect(view.post.alias).not.toEqual((await (await read(other)).json()).post.alias);
    expect(JSON.stringify(view)).not.toContain(password);
    expect(JSON.stringify(view)).not.toMatch(/guest_hash|guestHash|author_id|report_flags/);
    await guest.addCookies([{ name: "brawl-locale", value: "ko", url: origin }]);
    const page = await guest.newPage();
    await page.goto("/community/" + id);
    await expect(page.getByText(comment.body, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "이 글에서 작성자 차단" }).first().click();
    await expect(page.getByText(comment.body, { exact: true })).toHaveCount(0);
    await expect(page.getByText(post.body, { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "이 글에서 차단 해제" }).first().click();
    await expect(page.getByText(post.body, { exact: true })).toBeVisible();
    const list = await (await guest.request.get("/api/community/posts?locale=ko&summary=1&category=question&field=body&sort=byComments&query=" + tag)).json();
    expect(list.posts.map((p: {id:string}) => p.id)).toEqual([id, other]);
    expect(list.posts[0]).not.toHaveProperty("body");
    expect((await guest.request.get("/api/community/posts?mine=1")).status()).toBe(401);
    const report = await guest.request.post("/api/community/report", { headers, data: { kind: "comment", id: replyTo, reason: "privacy" } });
    expect(report.status()).toBe(200);
    expect((await pool.query("SELECT report_flags FROM community_comments WHERE id=$1",[replyTo])).rows[0].report_flags).toBe(4);
    const target = { kind: "post", id, password, revision: 0 };
    expect((await send({ ...target, password: randomUUID() }, "DELETE")).status()).toBe(404);
    expect((await send({ ...target, title: "수정", body: "변경", acceptRules: true }, "PATCH")).status()).toBe(200);
    expect((await send(target, "DELETE")).status()).toBe(409);
    expect((await send({ ...target, revision: 1 }, "DELETE")).status()).toBe(200);
    expect((await read(id)).status()).toBe(404);
    const member = await context.request.post("/api/community/posts", { headers, data: {
      title: post.title, body: post.body, locale: "ko", acceptRules: true, expectedUserId: syntheticAccount.userId,
    } });
    expect(member.status()).toBe(201);
    const memberId = (await member.json()).id;
    expect((await send({ ...target, id: memberId }, "DELETE")).status()).toBe(404);
    expect((await read(memberId)).status()).toBe(200);
  } finally {
    await guest.close();
    try { await pool.query("DELETE FROM community_posts WHERE id = ANY($1::uuid[]) AND author_id IS NULL",[ids]); }
    finally { await pool.end(); }
  }
});
