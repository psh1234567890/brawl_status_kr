import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "./fixtures/auth";

const connectionString = process.env.DATABASE_URL;
const enabled = process.env.COMMUNITY_ENGAGEMENT_ENABLED === "1";
test.skip(!connectionString, "Requires synthetic accounts");
if (connectionString) {
  const url = new URL(connectionString);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !url.pathname.endsWith("_test")) {
    throw new Error("Only loopback test databases are supported.");
  }
}

test("engagement stays closed by default", async ({ request }) => {
  test.skip(enabled);
  const path = "/api/community/posts/" + randomUUID() + "/actions";
  for (const url of [path, "/api/community/popular", "/api/community/bookmarks"]) {
    expect((await request.get(url)).status()).toBe(404);
  }
  expect((await request.put(path)).status()).toBe(404);
  expect((await request.put("/api/admin/community/pin")).status()).toBe(404);
  expect((await request.get("/api/community/posts?sort=recommended")).status()).toBe(400);
});

test("votes, personal bookmarks, moderator notices and visibility across sessions", async ({ page, context, browser, syntheticAccount, baseURL }) => {
  test.skip(!enabled);
  const db = new Pool({ connectionString, max: 1 });
  const visitor = await browser.newContext({ baseURL });
  const id = randomUUID();
  const title = "Question " + id.slice(0,6);
  const expectedUserId = syntheticAccount.userId;
  const headers = { Origin: baseURL! };
  const path = "/api/community/posts/" + id;
  const api = context.request;
  const put = (data: object) => api.put(path + "/actions", { headers, data: { expectedUserId, ...data } });
  const popular = async () => {
    const response = await visitor.request.get("/api/community/popular?period=day&locale=en");
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("no-store");
    const body = await response.json();
    expect(JSON.stringify(body)).not.toMatch(/bookmarked|user_id|guest_hash|viewer|moderationNote/i);
    return body.posts as Array<{ id: string; recommendationCount: number }>;
  };
  const pin = (revision: number) => api.put("/api/admin/community/pin", {
    headers, data: { id, expectedUserId, revision, pinned:true, note:"Synthetic notice" },
  });
  try {
    await db.query("CREATE SCHEMA IF NOT EXISTS analytics_private");
    await db.query("CREATE TABLE IF NOT EXISTS analytics_private.usage_admin_allowlist(user_id uuid PRIMARY KEY)");
    await db.query(`INSERT INTO community_posts(id,guest_alias,guest_hash,locale,title,body,evidence_urls,status)
      VALUES ($1,'Example #1234abcd',repeat('x',161),'en',$2,'Synthetic only','[]','published')`,[id,title]);
    const guest = visitor.request;
    expect((await guest.get("/api/community/bookmarks")).status()).toBe(401);
    expect((await guest.put(path + "/actions",{ headers, data: { expectedUserId,recommended:true } })).status()).toBe(401);
    expect((await api.put(path + "/actions",{ headers: { Origin:"https://other.invalid" }, data: {} })).status()).toBe(403);
    expect((await put({expectedUserId: randomUUID(),recommended:true})).status()).toBe(403);
    expect((await put({recommended:"true"})).status()).toBe(400);
    expect((await put({recommended:true,bookmarked:true})).status()).toBe(400);
    expect((await api.get("/api/community/popular?period=unknown")).status()).toBe(400);
    expect((await pin(0)).status()).toBe(404);
    const own = await api.post("/api/community/posts",{ headers, data: {
      expectedUserId,locale:"en",title:"Own",body:"Member post",acceptRules:true,
    } });
    expect(own.status()).toBe(201);
    const ownerPath = "/api/community/posts/" + (await own.json()).id + "/actions";
    const forbidden = await api.put(ownerPath,{headers,data:{expectedUserId,recommended:true}});
    expect(forbidden.status()).toBe(403);
    expect(await forbidden.json()).toEqual({error:"SELF_RECOMMENDATION"});
    const responses = await Promise.all(Array.from({length:6},()=>put({recommended:true})));
    for (const response of responses) expect(await response.json()).toEqual({recommended:true,recommendationCount:1});
    expect(await (await put({bookmarked:true})).json()).toEqual({bookmarked:true});
    expect((await (await api.get("/api/community/bookmarks?locale=en")).json()).posts[0].id).toBe(id);
    const personal = { recommendationCount:1, viewer:{state:"member",isOwner:false,recommended:true,bookmarked:true} };
    expect(await (await api.get(path + "/actions")).json()).toEqual(personal);
    expect((await (await api.get(path)).json()).engagement).toEqual(personal);
    expect((await (await guest.get(path)).json()).engagement).toEqual({recommendationCount:1,viewer:{state:"guest"}});
    expect(await popular()).toContainEqual(expect.objectContaining({id,recommendationCount:1}));
    await page.setViewportSize({ width: 360, height: 800 });
    let actionReads = 0;
    page.on("request", request => {
      if (request.method() === "GET" && new URL(request.url()).pathname === path + "/actions") actionReads++;
    });
    await page.goto("/en/community/" + id);
    await expect(page.getByText(title,{exact:true})).toBeVisible();
    const vote = page.getByRole("button", { name: "Recommend", exact: true });
    const bookmark = page.getByRole("button", { name: "Bookmark", exact: true });
    for (const button of [vote, bookmark]) {
      await expect(button).toHaveAttribute("aria-pressed", "true");
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "false");
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
    }
    expect(actionReads).toBe(0);
    expect(await (await api.get(path + "/actions")).json()).toEqual(personal);
    await page.goto("/en/community");
    await bookmark.click();
    await expect(bookmark).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await expect(page.getByText("Own", { exact: true })).toHaveCount(0);
    const top = page.getByRole("button", { name: "Popular", exact: true });
    await top.click();
    await expect(top).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await page.goto("/en");
    const section = page.getByRole("region", { name: "Popular posts" });
    await expect(async () => {
      // The feed is immediately after the shortcuts. Jumping to the footer can skip the observer.
      await page.locator("main nav").last().evaluate(nav => nav.scrollIntoView({ block: "end", behavior: "instant" }));
      await expect(section).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: 8000 });
    const link = section.getByRole("link", { name: title });
    await expect(link).toBeVisible();
    await section.getByRole("button", { name: "Daily" }).click();
    await expect(link).toBeVisible();
    await link.click();
    await expect(vote).toHaveAttribute("aria-pressed", "true");
    await db.query("INSERT INTO analytics_private.usage_admin_allowlist VALUES ($1)",[expectedUserId]);
    expect((await pin(0)).status()).toBe(200);
    expect((await pin(0)).status()).toBe(409);
    const hide = await api.patch("/api/admin/community",{headers,data:{
      expectedUserId,kind:"post",id,revision:1,status:"hidden",note:"Visibility test",
    }});
    expect(hide.status()).toBe(200);
    expect((await popular()).some(row => row.id === id)).toBe(false);
    expect((await (await api.get("/api/community/bookmarks?locale=en")).json()).posts).toEqual([]);
    expect((await put({recommended:true})).status()).toBe(404);
    expect((await guest.get(path)).status()).toBe(404);
    await vote.click();
    await expect(page.getByText(title, { exact: true })).toHaveCount(0);
    await db.query("UPDATE auth_users SET onboarding_completed_at=NULL WHERE id=$1",[expectedUserId]);
    expect((await put({bookmarked:true})).status()).toBe(428);
  } finally {
    await visitor.close();
    try {
      await db.query("DELETE FROM community_posts WHERE id=$1 AND title=$2 AND author_id IS NULL",[id,title]);
      await db.query("DELETE FROM analytics_private.usage_admin_allowlist WHERE user_id=$1",[expectedUserId]);
    } finally { await db.end(); }
  }
});
