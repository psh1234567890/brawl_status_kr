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
    }})).status()).toBe(400);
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
