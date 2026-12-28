import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { test, expect } from "./fixtures/auth";

const url = process.env.DATABASE_URL;
const enabled = process.env.COMMUNITY_SHARING_ENABLED === "1";
test.skip(!url || process.env.COMMUNITY_GUEST_UI_TEST !== "1");
if (url && (!["127.0.0.1","localhost","[::1]"].includes(new URL(url).hostname) || !new URL(url).pathname.endsWith("_test"))) {
  throw new Error("Disposable database required");
}

test("only completed members can publish projections, and withdrawal revokes the public snapshot", async ({
  context, baseURL, browser, syntheticAccount,
}) => {
  const visitor = await browser.newContext({ baseURL });
  const api = context.request;
  const db = new Pool({ connectionString:url, max:1 });
  const headers = { Origin:baseURL! };
  const posts = "/api/community/posts";
  const expectedUserId = syntheticAccount.userId;
  const gameCard = { kind:"profile", victories:0 };
  const data = { title:"My stats", body:"Test only", locale:"en", expectedUserId, acceptRules:true, gameCard };
  const post = (extra: object = {}) => api.post(posts,{headers,data:{...data,...extra}});
  try {
    if (!enabled) {
      expect((await post()).status()).toBe(403);
      expect((await api.get(posts + "/" + randomUUID() + "/card")).status()).toBe(404);
      return;
    }
    expect((await visitor.request.post(posts,{headers,data})).status()).toBe(401);
    expect((await visitor.request.post("/api/community/guest",{headers,data:{
      kind:"post",title:"Guest",body:"Test",locale:"en",acceptRules:true,password:randomUUID(),gameCard,
    }})).status()).toBe(process.env.COMMUNITY_GUEST_WRITES === "1" ? 400 : 404);
    expect((await post({expectedUserId:randomUUID()})).status()).toBe(403);
    expect((await api.post(posts,{headers:{ Origin:"https://other.invalid" },data})).status()).toBe(403);
    for (const extra of [{tag:"private"},{players:[{}]},{capturedAt:"2026-01-01"},{url:"https://other.invalid"}]) {
      expect((await post({gameCard:{...gameCard,...extra}})).status()).toBe(400);
    }
    const response = await post();
    expect(response.status()).toBe(201);
    const path = posts + "/" + (await response.json()).id;
    const publicPost = (await (await visitor.request.get(path)).json()).post;
    const card = { ...gameCard, capturedAt:publicPost.createdAt };
    expect(publicPost.gameCard).toEqual(card);
    const confirm = await visitor.request.get(path + "/card");
    expect(confirm.headers()["cache-control"]).toContain("no-store");
    expect(await confirm.json()).toEqual({ gameCard:card });
    expect(await (await api.get(posts+"?locale=en")).text()).not.toContain("gameCard");
    expect((await api.post(path + "/comments",{headers,data:{expectedUserId,body:"Reply",acceptRules:true,gameCard}})).status()).toBe(400);
    expect((await api.delete(path,{headers,data:{expectedUserId}})).status()).toBe(200);
    expect((await visitor.request.get(path + "/card")).status()).toBe(404);
    expect((await api.get(path + "/card")).status()).toBe(404);
    expect((await (await api.get(path)).json()).post).not.toHaveProperty("gameCard");
    await db.query("UPDATE auth_users SET onboarding_completed_at=NULL WHERE id=$1",[expectedUserId]);
    expect((await post()).status()).toBe(428);
  } finally { await visitor.close(); await db.end(); }
});

test("sharing a profile keeps unchecked fields out of the request, PNG and public link", async ({
  page, context, baseURL, syntheticAccount,
}) => {
  test.skip(!enabled);
  test.setTimeout(60000);
  await page.setViewportSize({ width:360, height:800 });
  await context.addCookies([{ name:"brawl-locale", value:"ko", url:baseURL! }]);
  // Intercept the clipboard in this tab, never overwrite the desktop clipboard.
  await page.addInitScript(() => {
    Object.defineProperty(navigator,"clipboard",{value:{
      writeText:async (url:string) => { document.documentElement.dataset.copied = url; },
    }});
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function(text,x,y,width) {
      document.documentElement.dataset.ink = (document.documentElement.dataset.ink ?? "") + "\n" + text;
      original.call(this,text,x,y,width);
    };
  });
  const tag = "PPPPPP";
  await page.route("**/api/**",route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/player") return route.fulfill({json:{
      tag:"#"+tag, name:"Private player", trophies:12345, highestTrophies:14000,
      expLevel:42, "3vs3Victories":777, soloVictories:1, duoVictories:2, brawlers:[],
    }});
    if (path.startsWith("/api/account") || path.startsWith("/api/community/")) return route.continue();
    return route.fulfill({ json:{ items:[], active:[], upcoming:[] } });
  });
  await page.goto("/?tag=" + tag);
  const button = (name:string) => page.getByRole("button",{name,exact:true});
  await button("플레이어 전적 · 공유 미리보기").click();
  const preview = page.getByRole("region",{name:"공유 미리보기"});
  await expect(preview.getByRole("checkbox")).toHaveCount(2);
  await preview.getByRole("checkbox").nth(1).uncheck();
  await expect(preview).not.toContainText("777");
  await expect(button("링크 복사")).toHaveCount(0);
  await button("게시판 공유").click();
  const title = page.locator("input[name=title]");
  await title.fill("Snapshot only");
  await button("첨부 제거").click();
  await expect(title).toHaveValue("Snapshot only");
  await button("첨부").click();
  await page.locator("textarea[name=body]").fill("Game notes");
  const posted = page.waitForResponse(r => r.url().endsWith("/api/community/posts") && r.request().method()==="POST");
  await page.locator("form").filter({has:title}).locator("button[type=submit]").click();
  const response = await posted;
  expect(response.status()).toBe(201);
  const sent = response.request().postDataJSON();
  expect(sent.gameCard).toEqual({ kind:"profile",trophies:12345 });
  expect(JSON.stringify(sent)).not.toMatch(/PPPPPP|Private player|victories|capturedAt/);
  const id = (await response.json()).id;
  await expect(page).toHaveURL(baseURL + "/community/" + id);
  await expect(preview).toContainText("12,345");
  await expect(preview).not.toContainText("777");
  await expect(button("최신 전적 보기")).toHaveCount(0);
  await button("링크 복사").click();
  await expect(page.locator("html")).toHaveAttribute("data-copied",baseURL + "/community/" + id);
  const file = page.waitForEvent("download");
  await button("이미지 저장").click();
  const downloaded = await file;
  expect(downloaded.suggestedFilename()).toBe("brawloop.png");
  const bytes = await readFile(await downloaded.path());
  expect(bytes.subarray(0,8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(bytes.readUInt32BE(16)).toBe(1080);
  const ink = await page.locator("html").getAttribute("data-ink");
  expect(ink).toContain("12,345");
  expect(ink).not.toMatch(/777|PPPPPP|Private player/);
  const withdraw = await context.request.delete("/api/community/posts/" + id,{
    headers:{ Origin:baseURL! },data:{expectedUserId:syntheticAccount.userId},
  });
  expect(withdraw.status()).toBe(200);
  await page.locator("html").evaluate(el => el.removeAttribute("data-copied"));
  await button("링크 복사").click();
  await expect(preview).toHaveCount(0);
  await expect(page.locator("html")).not.toHaveAttribute("data-copied",/.+/);
});

test("the six card kinds survive storage without extra public fields", async ({context, syntheticAccount, baseURL}) => {
  test.skip(!enabled);
  test.setTimeout(60000);
  const api = context.request;
  const expectedUserId = syntheticAccount.userId;
  const headers = { Origin:baseURL! };
  const endpoint = "/api/community/posts";
  const cards = [
    {kind:"profile", trophies:0, victories:0},
    {kind:"battle", mapId:15000007, modeId:"48000000", result:"draw", brawlerId:16000000, trophyChange:0},
    {kind:"map", mapId:15000007, modeId:"48000000"},
    {kind:"brawler", brawlerId:16000000},
    {kind:"team", brawlerIds:[16000000,16000001,16000002]},
    {kind:"build", brawlerId:16000000, gearIds:[62000000,62000002]},
  ];
  for (const gameCard of cards) {
    const data = {title:"Example", body:"Test", locale:"ko", acceptRules:true, expectedUserId, gameCard,
      ...(gameCard.kind === "map" ? {catalog:{mapId:15000007,modeId:"48000000",mapTopic:"guide"}} : {})};
    const result = await api.post(endpoint,{ headers,data });
    expect(result.status(),gameCard.kind).toBe(201);
    const path = endpoint + "/" + (await result.json()).id;
    const {post} = await (await api.get(path)).json();
    expect(post.gameCard).toEqual({ ...gameCard,capturedAt:post.createdAt });
    expect(await (await api.get(path + "/card")).json()).toEqual({gameCard:post.gameCard});
    if (gameCard.kind === "team") expect(post.gameCardLabels.team).toHaveLength(3);
    if (gameCard.kind === "map") expect(post.gameCardLabels.mode).toBeTruthy();
  }
});
