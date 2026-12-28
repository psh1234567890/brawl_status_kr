import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { getCommunityMessages } from "../src/i18n/communityMessages";
import { verifyLifecycle } from "./fixtures/communityLifecycle";
import { test, expect } from "./fixtures/auth";

const url = process.env.DATABASE_URL;
const enabled = process.env.COMMUNITY_CATALOG_ENABLED === "1";
test.skip(!url || process.env.COMMUNITY_GUEST_UI_TEST !== "1");
if (url && (!["127.0.0.1","localhost","[::1]"].includes(new URL(url).hostname) || !new URL(url).pathname.endsWith("_test"))) {
  throw new Error("Disposable database required");
}

test("catalog links stay closed until enabled", async ({ request }) => {
  test.skip(enabled);
  for (const path of ["/api/community/catalog", "/api/community/catalog/brawlers"]) {
    expect((await request.get(path)).status()).toBe(404);
  }
});

const guestWrites = process.env.COMMUNITY_GUEST_WRITES === "1";

test("members can link a map and brawler while visitors have read-only access", async ({
  page, browser, baseURL, syntheticAccount,
}) => {
  test.skip(!enabled || guestWrites);
  expect(syntheticAccount.userId).toBeTruthy();
  const routes = Object.keys(JSON.parse(readFileSync(".next/prerender-manifest.json", "utf8")).routes);
  const map = routes.find(path => /^\/en\/maps\/\d+$/.test(path))!;
  const brawler = routes.find(path => /^\/en\/brawlers\/\d+$/.test(path))!;
  const visitor = await browser.newPage({baseURL, viewport:{width:360,height:800}});
  const title = "Member guide " + randomUUID().slice(0,8);
  try {
    for (const view of [visitor,page]) {
      await view.goto(map);
      await view.getByRole("tab",{name:"Guides",exact:true}).click();
      await view.getByRole("button",{name:"Write the first post"}).click();
      if (view === visitor) {
        await expect(visitor.getByText(getCommunityMessages("en").loginNotice,{exact:true})).toBeVisible();
        await expect(visitor.locator("input[name=title]")).toHaveCount(0);
      }
    }
    const id = brawler.split("/").pop()!;
    await page.locator("select").filter({has:page.locator('option[value="'+id+'"]')}).selectOption(id);
    const form = page.locator("form").filter({has:page.locator("input[name=title]")});
    await form.locator("input[name=title]").fill(title);
    await form.locator("textarea[name=body]").fill("Try the left lane.");
    const result = page.waitForResponse(r => r.url().endsWith("/api/community/posts") && r.request().method() === "POST");
    await form.locator("button[type=submit]").click();
    const created = await result;
    expect(created.status()).toBe(201);
    const href = "/en/community/" + (await created.json()).id;
    await expect(page.getByRole("link",{name:title})).toHaveAttribute("href",href);
    await visitor.goto(brawler);
    await visitor.getByRole("tab",{name:"Discussion"}).click();
    await expect(visitor.getByRole("link",{name:title})).toHaveAttribute("href",href);
  } finally {
    await visitor.close();
  }
});

test("one post across map, brawler and board, inline member comment and moderation", async ({
  browser, context, page, baseURL, syntheticAccount,
}) => {
  test.skip(!enabled || !guestWrites);
  test.setTimeout(75000);
  const routes = JSON.parse(readFileSync(".next/prerender-manifest.json", "utf8")).routes;
  const mapPath = Object.keys(routes).find(path => /^\/en\/maps\/\d+$/.test(path))!;
  const brawlerPath = Object.keys(routes).find(path => /^\/en\/brawlers\/\d+$/.test(path))!;
  expect(routes[mapPath].initialRevalidateSeconds).toBe(21600);
  expect(routes[brawlerPath].initialRevalidateSeconds).toBe(86400);
  const brawlerId = Number(brawlerPath.split("/").pop());
  const visitor = await browser.newContext({ baseURL, viewport: { width: 360, height: 800 } });
  const guest = await visitor.newPage();
  const pool = new Pool({ connectionString: url, max: 1 });
  const title = "Rotation " + randomUUID().slice(0,8);
  const member = syntheticAccount.userId;
  const headers = { Origin: baseURL! };
  const api = context.request;
  const queries: string[] = [];
  guest.on("request", request => {
    if (new URL(request.url()).pathname === "/api/community/catalog") queries.push(request.url());
  });
  let id: string | undefined;
  try {
    await guest.goto(mapPath);
    const guides = guest.getByRole("tab", { name: "Guides", exact: true });
    await expect(guides).toBeVisible();
    expect(queries).toEqual([]);
    await guides.click();
    const first = guest.getByRole("button", { name: "Write the first post" });
    await first.click();
    expect(queries.length).toBe(1);
    const picker = guest.locator("select").filter({ has: guest.locator('option[value="' + brawlerId + '"]') });
    await picker.selectOption(String(brawlerId));
    const form = guest.getByRole("form");
    await form.locator("input[name=title]").fill(title);
    await form.locator("select[name=category]").selectOption("question");
    await form.locator("textarea[name=body]").fill("What works on this map when the other team controls both lanes?");
    await form.locator("input[type=password]").fill(randomUUID());
    await form.getByRole("checkbox").check();
    const submitted = guest.waitForResponse(r => new URL(r.url()).pathname === "/api/community/guest");
    await form.locator("button[type=submit]").click();
    const created = await submitted;
    expect(created.status()).toBe(201);
    const questionId: string = (await created.json()).id;
    id = questionId;
    const href = "/en/community/" + id;
    await expect(guest.getByRole("link", { name: title })).toHaveAttribute("href", href);
    const listUrl = new URL(queries[0]);
    const feed = async (address: string) => {
      const response = await api.get(address);
      expect(response.status()).toBe(200);
      expect(response.headers()["cache-control"]).toContain("no-store");
      const data = await response.json();
      expect(JSON.stringify(data)).not.toMatch(/guest_hash|author_id|userId|evidence|moderationNote|viewer/i);
      return data.posts;
    };
    expect(await feed(listUrl.href)).toMatchObject([{ id, patchState: "current", authorType: "guest" }]);
    const brawlerUrl = "/api/community/catalog?locale=en&brawlerId=" + brawlerId + "&tab=discussion";
    expect(await feed(brawlerUrl)).toMatchObject([{ id }]);
    expect(await feed(listUrl.href.replace("locale=en","locale=ko"))).toEqual([]);
    const different = new URL(listUrl);
    different.searchParams.set("modeId", "2147483647");
    expect(await feed(different.href)).toEqual([]);
    await pool.query("UPDATE community_posts SET patch_number=1 WHERE id=$1", [id]);
    await guest.goto(brawlerPath);
    await guest.getByRole("tab", { name: "Discussion" }).click();
    await expect(guest.getByText("Previous patch", { exact: true })).toBeVisible();
    await expect(guest.getByRole("link", { name: title })).toHaveAttribute("href", href);
    await page.goto(mapPath);
    await page.getByRole("tab", { name: "Guides", exact: true }).click();
    const open = page.getByRole("button", { name: "Write a comment", exact: true });
    const submit = async (body: string) => {
      await open.click();
      const input = page.locator("textarea[name=body]");
      await input.fill(body);
      const posted = page.waitForResponse(r => r.url().endsWith("/" + id + "/comments"));
      await page.locator("form").filter({ has: input }).locator("button[type=submit]").click();
      return (await posted).status();
    };
    expect(await submit("Try lane control")).toBe(201);
    await expect(open).toBeVisible();
    expect(await feed(brawlerUrl)).toMatchObject([{ id, commentCount: 1, patchState: "previous" }]);
    const board = "/api/community/posts?locale=en&summary=1";
    expect(await feed(board)).toMatchObject([{ id, title, commentCount: 1 }]);
    await pool.query("CREATE SCHEMA IF NOT EXISTS analytics_private");
    await pool.query("CREATE TABLE IF NOT EXISTS analytics_private.usage_admin_allowlist(user_id uuid PRIMARY KEY)");
    await pool.query("INSERT INTO analytics_private.usage_admin_allowlist VALUES ($1)",[member]);
    await verifyLifecycle({ api, board: await context.newPage(), reader: await visitor.newPage(), id: questionId, title, member, headers,
      listings: [board, listUrl.href, brawlerUrl] });
    const reloaded = guest.waitForResponse(r => r.url().includes("/api/community/catalog?"));
    await guest.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    expect((await reloaded).status()).toBe(200);
    await expect(guest.getByRole("button", { name: "Write the first post" })).toBeVisible();
    await expect(guest.getByRole("link", { name: title })).toHaveCount(0);
    expect(await submit("Late comment")).toBe(404);
    await expect(page.getByRole("link", { name: title })).toHaveCount(0);
    for (const path of [board, listUrl.href, brawlerUrl]) expect(await feed(path)).toEqual([]);
    // A hidden post must remain recoverable with its original reply and both decisions.
    const retained = await pool.query(`
      SELECT p.title, p.status, p.review_revision, c.body,
        (SELECT count(*)::int FROM community_moderation_log WHERE post_id = p.id) AS decisions
      FROM community_posts p JOIN community_comments c ON c.post_id = p.id
      WHERE p.id = $1`, [id]);
    expect(retained.rows).toEqual([{
      title, status: "hidden", review_revision: 2, body: "Try lane control", decisions: 2,
    }]);
    const post = (catalog: object) => api.post("/api/community/posts", { headers, data: {
      expectedUserId: member, title: "Build", body: "Member setup", locale: "en", acceptRules: true, catalog,
    } });
    expect((await post({ brawlerIds:[brawlerId], brawlerTopic:"setup", patchNumber:3 })).status()).toBe(400);
    expect((await post({ mapId:Number(listUrl.searchParams.get("mapId")), modeId:"2147483647", mapTopic:"guide" })).status()).toBe(400);
    expect((await post({ brawlerIds:[brawlerId], brawlerTopic:"setup" })).status()).toBe(201);
    expect(await feed(brawlerUrl.replace("discussion","setup"))).toMatchObject([{ title:"Build", authorType:"member" }]);
  } finally {
    await visitor.close();
    try {
      if (id) await pool.query("DELETE FROM community_posts WHERE id=$1 AND title=$2 AND author_id IS NULL",[id,title]);
      if ((await pool.query("SELECT to_regclass('analytics_private.usage_admin_allowlist') AS t")).rows[0].t)
        await pool.query("DELETE FROM analytics_private.usage_admin_allowlist WHERE user_id=$1",[member]);
    } finally { await pool.end(); }
  }
});
