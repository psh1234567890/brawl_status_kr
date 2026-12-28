import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFileSync, writeFileSync } from "node:fs";
import { Pool } from "pg";
import sharp from "sharp";
import { getCommunityGuestMessages } from "../src/i18n/communityGuestMessages";
import { expect, test } from "./fixtures/auth";

const enabled = process.env.COMMUNITY_ROLLOUT_DRILL === "1";
test.skip(!enabled, "Opt-in local community release rehearsal");
if (enabled) {
  const db = new URL(process.env.DATABASE_URL ?? "");
  if (db.protocol !== "postgresql:" || db.hostname !== "127.0.0.1" || !db.pathname.endsWith("_test") ||
    db.search || db.hash || process.env.CI !== "1" || process.env.COMMUNITY_IMAGE_TEST_STORAGE !== "1" ||
    process.env.NETLIFY || process.env.VERCEL || process.env.SITE_ID) throw new Error("Disposable local database only");
}

// Restart the built server to exercise real environment reads. Never reuse a running app.
const origin = "http://localhost:31423";
const groups = [["Engagement", "Catalog"], ["Members", "Sharing"], ["Participation", "Growth"]];
async function withStage(stage: number, admin: string, run: (features: string[]) => Promise<void>) {
  const features = groups.slice(0, stage).flat();
  const env = { ...process.env, BETTER_AUTH_URL: origin, USAGE_ADMIN_USER_IDS: admin,
    COMMUNITY_PUBLIC_INDEXING: "0", COMMUNITY_GUEST_WRITES: "0",
    COMMUNITY_REPORTS_ENABLED: "0", COMMUNITY_GUEST_WITHDRAWALS: "0" } as NodeJS.ProcessEnv;
  for (const key of groups.flat()) env["COMMUNITY_" + key.toUpperCase() + "_ENABLED"] = features.includes(key) ? "1" : "0";
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "localhost", "-p", "31423"],
    { env, windowsHide: true, stdio: ["ignore", "pipe", "inherit"] });
  const closed = once(server, "close");
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Local server startup timed out")), 15000);
      server.stdout.on("data", chunk => {
        if (chunk.toString().includes("Ready in")) { clearTimeout(timeout); resolve(); }
      });
      server.once("exit", () => { clearTimeout(timeout); reject(new Error("Local server could not start")); });
      server.once("error", reject);
    });
    await run(features);
  } finally {
    server.kill();
    await closed;
  }
}

test("staged release, reverse rollback and reactivation keep the same data", async ({context, request, syntheticAccount}, testInfo) => {
  test.setTimeout(180000);
  const scope = {season: Number(process.env.COMMUNITY_SEASON_NUMBER), patch: Number(process.env.COMMUNITY_PATCH_NUMBER), modeId: 0};
  for (const n of [scope.season, scope.patch]) expect(Number.isSafeInteger(n) && n > 0 && n <= 2147483647).toBe(true);
  const routes = JSON.parse(readFileSync(".next/prerender-manifest.json", "utf8")).routes;
  const brawlerId = Number(Object.keys(routes).find(p => /^\/en\/brawlers\/\d+$/.test(p))!.split("/").pop());
  const member = syntheticAccount.userId;
  const session = (await context.cookies()).find(c => c.name === "better-auth.session_token")!;
  const headers = { Origin: origin, Cookie: session.name + "=" + session.value, "X-Expected-User-Id": member };
  const db = new Pool({connectionString:process.env.DATABASE_URL,max:1});
  const other = randomUUID(), otherPost = randomUUID();
  const base = "/api/community/";
  const input = {locale:"ko", acceptRules:true, title:"맵 공략", body:"왼쪽 통로에서 시작해요."};
  const rating = {brawlerId, gearId:0, stars:4, balance:0};
  const rows = {S:[brawlerId], A:[], B:[], C:[], D:[]};
  const image = await sharp({create:{width:96,height:96,channels:3,background:"#5842ce"}}).png().toBuffer();
  let photo = "", original = "", catalog = "", card = "", poll = "", originalBytes: Buffer | undefined;
  const examples: Record<string, unknown>[] = [];

  async function api(path: string, status: number, guest = false, method = "GET", body?: object) {
    const url = origin + (path.startsWith("/") ? path : base + path);
    const response = await request.fetch(url, {method, maxRedirects:0, headers: guest ? {Origin:origin} : headers,
      data: body && (guest ? body : {expectedUserId:member,...body})});
    expect(response.status(), method + " " + path + " " + (response.status() === status ? "" : await response.text())).toBe(status);
    expect(response.headers()["cache-control"]).toContain("no-store");
    return response.json();
  }

  try {
    await db.query("INSERT INTO auth_users(id,name,email) VALUES ($1,'Other',$2)", [other,other+"@example.invalid"]);
    const profile = await db.query("INSERT INTO community_profiles(user_id,alias,rules_version) VALUES ($1,$2,'test') RETURNING public_id",
      [other,"Loop-"+other.replaceAll("-","").slice(0,12).toUpperCase()]);
    const publicId = profile.rows[0].public_id;
    await db.query("INSERT INTO community_posts(id,author_id,locale,title,body,status,evidence_urls) VALUES ($1,$2,'ko','토론','함께해요','published','[]')",[otherPost,other]);

    for (const [i,stage] of [0,1,2,3,2,1,0,3].entries()) {
      const admin = i === 7;
      await test.step("stage " + stage + " / step " + i, () => withStage(stage, admin ? member : "", async features => {
        for (const guest of [true,false]) {
          const account = await api("/api/account",200,guest);
          expect(account.state).toBe(guest ? "guest" : "account");
          expect(account).not.toHaveProperty("communityGuestEnabled");
          for (const key of groups.flat()) {
            expect(account["community"+key+"Enabled"]).toBe(features.includes(key) ? true : undefined);
          }
        }
        expect((await request.get(origin+"/community/sitemap.xml")).status()).toBe(404);
        await api("profiles/"+publicId,stage >= 2 ? 200 : 404,true);
        for (const path of ["guest","report"]) await api(path,404,true,"POST",{});
        await api("popular", stage >= 1 ? 200 : 404,true);
        await api("posts?sort=recommended&summary=1",stage >= 1 ? 200 : 400,true);
        await api("bookmarks",stage >= 1 ? 401 : 404,true);
        const catalogPath = "catalog?locale=ko&tab=discussion&brawlerId="+brawlerId;
        await api("catalog?locale=ko&tab=guide&mapId=1&modeId=1",stage >= 1 ? 200 : 404,true);
        for (const tab of ["profile","blocked","notifications"]) await api("me?tab="+tab,stage >= 2 ? 200 : 404);
        await api("me",stage >= 2 ? 401 : 404,true);
        await api("growth?period=week",stage === 3 ? 401 : 404,true);
        await api("growth?period=week",stage === 3 ? 200 : 404);
        await api("tiers?modeId=0",stage === 3 ? 401 : 404,true);
        await api("ratings?modeId=0",stage === 3 ? 200 : 404,true);

        if (i === 0) {
          const upload = await request.post(origin+base+"images",{headers:{...headers,"Content-Type":"image/png"},data:image});
          expect(upload.status(),upload.status() === 201 ? "" : await upload.text()).toBe(201);
          photo = (await upload.json()).id;
          expect((await request.get(origin+base+"images/"+photo)).status()).toBe(404);
          original = (await api("posts",201,false,"POST",{...input,imageIds:[photo]})).id;
        }
        const post = "posts/"+original;
        const detail = await api(post,200);
        expect(detail.post).toMatchObject({isOwner:true,body:input.body,images:[{id:photo}]});
        const guestDetail = await api(post,200,true);
        expect(guestDetail.post.isOwner).toBe(false);
        expect(JSON.stringify(guestDetail)).not.toContain(member);
        expect(guestDetail.post.images).toEqual(detail.post.images);
        expect("engagement" in detail).toBe(stage >= 1);
        const attached = await request.get(origin+base+"images/"+photo);
        expect(attached.status()).toBe(200);
        expect(attached.headers()["cache-control"]).toContain("private");
        expect(attached.headers()["cache-control"]).toContain("no-store");
        originalBytes ??= await attached.body();
        expect(await attached.body()).toEqual(originalBytes);
        if (i === 1) {
          const comments = post+"/comments";
          const root = await api(comments,201,false,"POST",{body:"첫 댓글",acceptRules:true});
          const page = await context.newPage();
          try {
            await page.setViewportSize({width:320,height:568});
            await page.goto(origin+"/community/"+original);
            const labels = getCommunityGuestMessages("ko");
            const reply = page.getByRole("button",{name:labels.reply,exact:true});
            await expect(reply).toBeVisible();
            await expect(page.getByRole("button",{name:labels.report,exact:true})).toHaveCount(0);
            await reply.click();
            await expect(reply).toHaveAttribute("aria-expanded","true");
          } finally {
            await page.close();
          }
          const answer = {body:"같은 길로 가요",replyTo:root.id,acceptRules:true};
          await api(comments,401,true,"POST",answer);
          await api(comments,201,false,"POST",answer);
          await api("report",404,false,"POST",{});
          await api("posts/"+otherPost,404,false,"DELETE",{});

          catalog = (await api("posts",201,false,"POST",{...input,title:"브롤러 토론",catalog:{brawlerIds:[brawlerId],brawlerTopic:"discussion"}})).id;
          await api(post+"/actions",403,false,"PUT",{recommended:true});
          await api(post+"/actions",200,false,"PUT",{bookmarked:true});
          await api("posts/"+otherPost+"/actions",200,false,"PUT",{recommended:true});
        }
        const list = await api(catalogPath,stage >= 1 ? 200 : 404,true);
        if (stage >= 1) {
          expect(list.posts).toContainEqual(expect.objectContaining({id:catalog,patchState:"current"}));
          expect((await api(post+"/actions",200)).viewer.bookmarked).toBe(true);
          expect((await api(post,200)).comments).toContainEqual(expect.objectContaining({body:"같은 길로 가요",replyTo:expect.any(String)}));
          expect((await api("bookmarks",200)).posts).toContainEqual(expect.objectContaining({id:original}));
        } else await api(post+"/actions",404,false,"PUT",{bookmarked:false});

        if (i === 2) {
          card = (await api("posts",201,false,"POST",{...input,title:"공유 카드",gameCard:{kind:"profile",trophies:0}})).id;
          await api("me?action=block",200,false,"POST",{publicId,blocked:true});
          await api("posts/"+otherPost,404);
          await api("posts/"+otherPost,200,true);
          await api("me?action=preferences",200,false,"POST",{reply:true,notice:false});
        }
        if (card) {
          const cardView = await api("posts/"+card,200,true);
          expect("gameCard" in cardView.post).toBe(stage >= 2);
          await api("posts/"+card+"/card",stage >= 2 ? 200 : 404,true);
          // Stored blocks still apply when profile editing is rolled back.
          await api("posts/"+otherPost,404);
          await api("posts/"+otherPost,200,true);
          expect((await api("posts?locale=ko&summary=1",200)).posts)
            .not.toContainEqual(expect.objectContaining({id:otherPost}));
          if (stage >= 1) {
            expect((await api("popular",200)).posts).not.toContainEqual(expect.objectContaining({id:otherPost}));
            await api("posts/"+otherPost+"/actions",404,false,"PUT",{recommended:true});
          }
          if (stage >= 2) {
            expect(await api("me?tab=notifications",200)).toMatchObject({preferences:{reply:true,notice:false}});
          }
          if (admin) {
            await api("me?action=block",200,false,"POST",{publicId,blocked:false});
            expect((await api("posts/"+otherPost+"/actions",200)).viewer.recommended).toBe(true);
          }
        }
        if (i === 3) {
          poll = (await api("posts",201,false,"POST",{...input,title:"어느 길로 갈까요",poll:{
            options:[{label:"왼쪽"},{label:"오른쪽"}],maxChoices:1,endsAt:new Date(Date.now()+3600000).toISOString()
          }})).id;
          await api("posts/"+poll+"/vote",200,false,"PUT",{selected:[0]});
          await api("ratings",200,false,"PUT",{scope,rating});
          await api("tiers",200,false,"PUT",{scope,rows,revision:0,shared:false});
        }
        if (poll) {
          const result = await api("posts/"+poll,200);
          if (stage === 3) {
            expect(result.poll).toMatchObject({counts:[1,0],selected:[0]});
            expect(await api("ratings?modeId=0",200)).toMatchObject({scope,mine:[rating]});
            expect(await api("tiers?modeId=0",200)).toMatchObject({scope,rows,revision:1});
          } else {
            expect(result).not.toHaveProperty("poll");
            await api("posts/"+poll+"/vote",404,false,"PUT",{selected:[1]});
            await api("tiers?modeId=0",404);
          }
        }
        if (i <= 3) {
          examples.push({
            stage, accountOverlay: Object.fromEntries(features.map(f => ["community"+f+"Enabled",true])),
            owner: await api(post,200), guest: guestDetail,
            ...(card && {shared:await api("posts/"+card,200,true)}),
            ...(poll && {voted:await api("posts/"+poll,200)}),
          });
        }
        const pin = {id:original,revision:0,pinned:true,note:"합성 공지"};
        await api("/api/admin/community/pin",admin ? 200 : 404,false,"PUT",pin);
        if (admin) {
          await api("/api/admin/community/pin",200,false,"PUT",{...pin,revision:1,pinned:false});
          await api("posts/"+card,200,false,"DELETE",{});
          await api("posts/"+card+"/card",404,true);
          expect((await api(post,200)).post.images).toEqual(detail.post.images);
        }
      }));
    }
    writeFileSync(testInfo.outputPath("k16-synthetic.json"), JSON.stringify(examples,null,2));
  } finally {
    await db.query("DELETE FROM auth_users WHERE id=$1",[other]).finally(() => db.end());
  }
});
