import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { Pool } from "pg";
import sharp from "sharp";
import { getCommunityGuestMessages } from "../src/i18n/communityGuestMessages";
import { getCommunityMessages } from "../src/i18n/communityMessages";
import { test, expect } from "./fixtures/auth";

const run = process.env.COMMUNITY_SAFETY_DRILL === "1";
const write = process.env.COMMUNITY_GUEST_WRITES === "1";
const withdraw = process.env.COMMUNITY_GUEST_WITHDRAWALS === "1";
const report = process.env.COMMUNITY_REPORTS_ENABLED === "1";
const connectionString = process.env.DATABASE_URL;
test.skip(!run, "Run each safety scenario with a fresh disposable DB and IP quota");
if (run) {
  const db = new URL(connectionString ?? "");
  if (db.protocol !== "postgresql:" || db.hostname !== "127.0.0.1" || !db.pathname.endsWith("_test") ||
    db.search || db.hash || process.env.CI !== "1" || process.env.COMMUNITY_IMAGE_TEST_STORAGE !== "1" ||
    process.env.VERCEL || process.env.NETLIFY || process.env.SITE_ID) throw new Error("Use an isolated loopback database");
}
const root = "/api/community/";
const guest = root+"guest";
const copy = getCommunityGuestMessages("ko");

test("reporting and withdrawal remain independent when guest publishing stops", async ({
  request, page, browser, baseURL,
}) => {
  test.skip(write);
  const id = randomUUID();
  const password = randomUUID();
  const db = new Pool({connectionString,max:1});
  const headers = {Origin:baseURL!};
  const target = {kind:"post",id,password,revision:0};
  const data = {kind:"post",id,reason:"privacy"};
  const title = "지도에서 이동하는 순서";
  const snapshot = async () => (await db.query(
    "SELECT report_flags, xmin::text AS version FROM community_posts WHERE id=$1",[id])).rows[0];
  try {
    await db.query(`INSERT INTO community_posts(id,guest_alias,guest_hash,locale,title,body,status,evidence_urls)
      VALUES ($1,'ㅇㅇ #1234abcd',$2,'ko',$3,'공개 글입니다.','published','[]')`,[id,await hashPassword(password),title]);
    const flags = await (await request.get("/api/account")).json();
    expect(flags.state).toBe("guest");
    expect(flags).not.toHaveProperty("communityGuestEnabled");
    expect(flags.communityGuestWithdrawalEnabled).toBe(withdraw || undefined);
    expect(flags.communityReportsEnabled).toBe(report || undefined);
    for (const method of ["POST","PATCH"]) {
      expect((await request.fetch(guest,{headers,method,data:target})).status()).toBe(404);
    }
    await page.setViewportSize({width:320,height:568});
    await page.goto("/community/"+id);
    const article = page.getByRole("article").filter({hasText:title});
    const button = (name:string) => article.getByRole("button",{name,exact:true});
    await expect(article).toBeVisible();
    await expect(button(copy.edit)).toHaveCount(0);
    await expect(page.locator("textarea[name=body]")).toHaveCount(0);
    if (report) {
      await button(copy.report).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("combobox").selectOption("privacy");
      await dialog.getByRole("button",{name:copy.report}).click();
      await expect(article.getByText(copy.received)).toBeVisible();
      const initial = await snapshot();
      expect(initial.report_flags).toBe(4);
      const again = await request.post(root+"report",{headers,data});
      expect(again.status()).toBe(200);
      expect(await snapshot()).toEqual(initial);
      const other = await browser.newContext({baseURL});
      try {
        expect((await other.request.post(root+"report",{headers,data:{...data,reason:"spam"}})).status()).toBe(200);
        expect((await snapshot()).report_flags).toBe(5);
      } finally { await other.close(); }
    } else {
      await expect(button(copy.report)).toHaveCount(0);
      expect((await request.post(root+"report",{headers,data})).status()).toBe(404);
    }
    const remove = button(getCommunityMessages("ko").withdraw);
    if (!withdraw) {
      await expect(remove).toHaveCount(0);
      expect((await request.delete(guest,{headers,data:target})).status()).toBe(404);
      return;
    }
    expect((await request.delete(guest,{headers,data:{...target,password:randomUUID()}})).status()).toBe(404);
    await remove.click();
    const form = article.locator("form").filter({has:page.locator("input[type=password]")});
    await form.locator("input[type=password]").fill(password);
    const result = page.waitForResponse(r => r.url().endsWith(guest) && r.request().method()==="DELETE");
    await form.locator("button[type=submit]").click();
    expect((await result).status()).toBe(200);
    expect((await request.get(root+"posts/"+id)).status()).toBe(404);
    expect((await request.post(root+"report",{headers,data})).status()).toBe(404);
    expect((await db.query("SELECT status,guest_hash IS NOT NULL AS retained FROM community_posts WHERE id=$1",[id])).rows)
      .toEqual([{status:"withdrawn",retained:true}]);
  } finally {
    await db.query("DELETE FROM community_posts WHERE id=$1 AND author_id IS NULL AND title=$2",[id,title]).finally(()=>db.end());
  }
});

test("private drafts, guest attachments and a shared network quota", async ({
  request, context, syntheticAccount, browser, baseURL,
}) => {
  test.skip(!write);
  const db = new Pool({connectionString,max:1});
  const headers = {Origin:baseURL!};
  const path = root+"images";
  const password = randomUUID();
  const ids:string[] = [];
  const other = await browser.newContext({baseURL});
  try {
    const png = await sharp({create:{width:48,height:48,channels:3,background:"#384ef0"}}).png().toBuffer();
    const upload = {headers:{...headers,"Content-Type":"image/png","x-expected-user-id":syntheticAccount.userId},data:png};
    expect((await request.post(path,upload)).status()).toBe(401);
    const draft = await context.request.post(path,upload);
    expect(draft.status()).toBe(201);
    const photo = (await draft.json()).id;
    const own = await context.request.get(path+"/"+photo);
    expect(own.status()).toBe(200);
    expect(own.headers()["cache-control"]).toContain("private");
    const denied = await request.get(path+"/"+photo);
    expect(denied.status()).toBe(404);
    expect(denied.headers()["cache-control"]).toContain("no-store");
    const input = {kind:"post",locale:"ko",category:"team",password,title:"팀원 모집",acceptRules:true};
    const send = (body:string,extra:object={}) => request.post(guest,{headers,data:{...input,body,...extra}});
    expect((await send("함께해요",{imageIds:[photo]})).status()).toBe(400);
    expect((await send("함께해요",{alias:"관리_자"})).status()).toBe(400);
    expect((await send("카\u200b톡으로 연락해요")).status()).toBe(400);
    expect((await request.get(path+"/"+photo)).status()).toBe(404);
    for (const body of ["젬 그랩","핫 존","브롤 볼","하이스트"]) {
      const saved = await send(body);
      expect(saved.status()).toBe(201);
      ids.push((await saved.json()).id);
      if (ids.length === 1) expect((await send("젬  그랩")).status()).toBe(429);
    }
    const limited = await other.request.post(guest,{headers,data:{...input,body:"듀오 모집"}});
    expect(limited.status()).toBe(429);
    expect(Number(limited.headers()["retry-after"])).toBeGreaterThan(0);
    expect((await request.delete(guest,{headers,data:{kind:"post",password,id:ids[0],revision:0}})).status()).toBe(200);
  } finally {
    await other.close();
    await db.query("DELETE FROM community_posts WHERE id=ANY($1::uuid[]) AND author_id IS NULL",[ids]).finally(()=>db.end());
  }
});
