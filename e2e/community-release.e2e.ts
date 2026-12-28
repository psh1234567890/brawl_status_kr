import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import sharp from "sharp";
import { expect, test } from "./fixtures/auth";

const enabled = process.env.COMMUNITY_RELEASE_DRILL === "1";
test.skip(!enabled, "Requires an isolated writer fixture and its own request budget");
if (enabled) {
  const admin = new URL(process.env.NETLIFY_WRITER_TEST_ADMIN_URL ?? "");
  const writer = new URL(process.env.DATABASE_URL ?? "");
  for (const url of [admin, writer]) {
    if (url.protocol !== "postgresql:" || url.host !== "127.0.0.1:5432" ||
      url.pathname !== "/brawloop_writer_app_test" || url.search || url.hash ||
      process.env.CI !== "1" || process.env.COMMUNITY_IMAGE_TEST_STORAGE !== "1") throw new Error("Disposable CI database only");
  }
  if (admin.username !== "postgres" || writer.username !== "brawl_netlify_writer") throw new Error("Wrong test roles");
}

test("only the author can read the draft and guests cannot attach it", async ({ context, request, syntheticAccount, baseURL }) => {
  const headers = { Origin: baseURL! };
  const images = "/api/community/images";
  const data = await sharp({ create: { width: 32, height: 32, channels: 3, background: "#5842ce" } }).png().toBuffer();
  const upload = await context.request.post(images, { data, headers: {
    ...headers, "x-expected-user-id": syntheticAccount.userId, "Content-Type": "image/png",
  } });
  expect(upload.status()).toBe(201);
  const { id } = await upload.json();
  const path = images + "/" + id;
  const owner = await context.request.get(path);
  expect(owner.status()).toBe(200);
  expect(owner.headers()["cache-control"]).toContain("private");
  expect(owner.headers()["cache-control"]).toContain("no-store");
  const anonymous = await request.get(path);
  expect(anonymous.status()).toBe(404);
  expect(anonymous.headers()["cache-control"]).toContain("no-store");
  const guest = await request.post("/api/community/guest", { headers, data: {
    kind: "post", locale: "ko", password: randomUUID(), category: "team", title: "팀원 모집",
    body: "함께 플레이해요", acceptRules: true, imageIds: [id],
  } });
  expect(guest.status()).toBe(400);
  expect((await request.get(path)).status()).toBe(404);
  expect((await context.request.delete(path, { headers, data: { expectedUserId: syntheticAccount.userId } })).status()).toBe(200);
  expect((await context.request.get(path)).status()).toBe(404);
});

test("guest team posts reject contact details, respect hourly limits and allow withdrawal", async ({ request, baseURL }) => {
  const headers = { Origin: baseURL! };
  const path = "/api/community/guest";
  const actor = randomUUID();
  const seed = { kind: "post", locale: "ko", category: "team", password: actor, title: "팀원 모집", acceptRules: true };
  const send = (body: string) => request.post(path, { headers, data: { ...seed, body } });
  const admin = new Pool({connectionString: process.env.NETLIFY_WRITER_TEST_ADMIN_URL, max: 1});
  const ids: string[] = [];
  try {
    for (const text of ["연락은 example@example.invalid", "연락처 ０１０-１２３４-５６７８", "카톡 아이디"]) {
      const blocked = await send(text);
      expect(blocked.status()).toBe(400);
      expect(await blocked.json()).toMatchObject({error:"UNSAFE_CONTENT"});
    }
    for (const mode of ["젬 그랩","핫 존","브롤 볼","하이스트"]) {
      const saved = await send(mode + " 같이 해요");
      expect(saved.status()).toBe(201);
      ids.push((await saved.json()).id);
    }
    const limited = await send("듀오 같이 해요");
    expect(limited.status()).toBe(429);
    expect(Number(limited.headers()["retry-after"])).toBeGreaterThan(0);
    const view = await request.get("/api/community/posts/" + ids[0]);
    expect(view.status()).toBe(200);
    expect(await view.text()).not.toMatch(/guest_hash|guestHash|author_id|report_flags|password/i);
    const list = await request.get("/api/community/posts?locale=ko&page=1&summary=1");
    expect(list.status()).toBe(200);
    expect(await list.text()).not.toContain(actor);
    const removed = await request.delete(path,{headers,data:{kind:"post",password:actor,id:ids[0],revision:0}});
    expect(removed.status()).toBe(200);
    expect((await request.get("/api/community/posts/"+ids[0])).status()).toBe(404);
  } finally {
    try {
      await admin.query("DELETE FROM community_posts WHERE id=ANY($1::uuid[]) AND author_id IS NULL",[ids]);
    } finally { await admin.end(); }
  }
});
