import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { getCommunityMemberMessages } from "../src/i18n/communityMemberMessages";
import { getCommunityGuestMessages } from "../src/i18n/communityGuestMessages";
import { Pool } from "pg";
import { test, expect } from "./fixtures/auth";

const url = process.env.DATABASE_URL;
const enabled = process.env.COMMUNITY_MEMBERS_ENABLED === "1";
test.skip(!url || process.env.COMMUNITY_GUEST_UI_TEST !== "1");
if (url && (!["127.0.0.1","localhost","[::1]"].includes(new URL(url).hostname) || !new URL(url).pathname.endsWith("_test"))) {
  throw new Error("Disposable database required");
}
const me = "/api/community/me";
const profiles = "/api/community/profiles/";
const posts = "/api/community/posts";
const images = "/api/community/images";

test("member endpoints fail closed when disabled", async ({request}) => {
  test.skip(enabled);
  for (const endpoint of [me,profiles+randomUUID()]) expect((await request.get(endpoint)).status()).toBe(404);
  expect((await request.post(me+"?action=profile")).status()).toBe(404);
});

test("private profile, photo lifecycle, optimistic revisions and account removal", async ({context,baseURL,syntheticAccount,browser}) => {
  test.skip(!enabled);
  test.setTimeout(60000);
  const visitor = await browser.newContext({baseURL});
  const db = new Pool({connectionString:url,max:1});
  const api = context.request;
  const expectedUserId = syntheticAccount.userId;
  const headers = { Origin:baseURL!, "X-Expected-User-Id":expectedUserId };
  const profile = () => api.get(me,{headers});
  const save = (input:object) => api.post(me+"?action=profile",{headers,data:{expectedUserId,...input}});
  try {
    expect((await visitor.request.get(me)).status()).toBe(401);
    expect((await api.get(me,{headers:{"x-expected-user-id":randomUUID()}})).ok()).toBe(false);
    const fresh = await (await profile()).json();
    expect(fresh).toMatchObject({publicId:null,revision:0,draft:{nickname:"",avatarId:null},visibility:{bio:false,avatar:false,playerTag:false,favoriteBrawler:false}});
    expect(JSON.stringify(fresh)).not.toContain(syntheticAccount.email);
    const data = await sharp({create:{width:20,height:20,channels:3,background:"red"}}).png().toBuffer();
    const photo = await api.post(images,{headers:{...headers,"Content-Type":"image/png"},data});
    expect(photo.status()).toBe(201);
    const avatarId = (await photo.json()).id;
    const options = await api.get("/api/community/catalog/brawlers?locale=ko");
    const favoriteBrawlerId = (await options.json()).choices[0].id;
    const draft = {...fresh.draft,favoriteBrawlerId,nickname:"루프 친구",bio:"맵 공략",playerTag:"#PPPPP",avatarId};
    const edit = {revision:0,draft,visibility:fresh.visibility};
    for (const bad of [{nickname:"운 영자"},{nickname:"test@example.com"},{bio:"https://example.com"},{verified:true},{playerTag:"invalid"}]) {
      expect((await save({...edit,draft:{...draft,...bad}})).status()).toBe(400);
    }
    expect((await save({...edit,expectedUserId:randomUUID()})).ok()).toBeFalsy();
    const saved = await save(edit);
    expect(saved.status()).toBe(200);
    const { publicId } = await saved.json();
    expect(publicId).not.toBe(expectedUserId);
    const view = () => visitor.request.get(profiles+publicId);
    expect(await (await view()).json()).toEqual({publicId,nickname:draft.nickname});
    expect((await view()).headers()["cache-control"]).toContain("no-store");
    expect((await visitor.request.get(profiles+expectedUserId)).status()).toBe(404);
    expect((await save(edit)).status()).toBe(409);
    expect((await save({...edit,revision:1,draft:{...draft,avatarId:randomUUID()}})).status()).toBe(400);
    expect((await (await profile()).json()).draft).toEqual(draft);
    const image = images+"/"+avatarId;
    expect((await visitor.request.get(image)).status()).toBe(404);
    await db.query("UPDATE community_images SET created_at=now()-interval '48 hours' WHERE id=$1",[avatarId]);
    expect((await api.get(image)).status()).toBe(200);
    const visibility = {...fresh.visibility,avatar:true,bio:true,playerTag:true,favoriteBrawler:true};
    expect((await save({...edit,visibility,revision:1})).status()).toBe(200);
    expect(await (await view()).json()).toEqual({publicId,nickname:draft.nickname,favoriteBrawlerId,bio:draft.bio,playerTag:"#PPPPP",avatarId});
    expect((await visitor.request.get(image)).status()).toBe(200);
    expect((await api.post(posts,{headers,data:{expectedUserId,acceptRules:true,title:"Test title",body:"Synthetic post",imageIds:[avatarId]}})).status()).toBe(400);
    expect((await api.delete(image,{headers,data:{expectedUserId}})).status()).toBe(404);
    expect((await db.query("SELECT rules_version,accepted_at FROM community_profiles WHERE user_id=$1",[expectedUserId])).rows[0]).toEqual({rules_version:null,accepted_at:null});
    expect((await save({...edit,revision:2})).status()).toBe(200);
    expect((await visitor.request.get(image)).status()).toBe(404);
    await db.query("DELETE FROM auth_users WHERE id=$1",[expectedUserId]);
    expect((await view()).status()).toBe(404);
    expect((await db.query("SELECT FROM community_images WHERE id=$1",[avatarId])).rowCount).toBe(0);
    expect((await db.query("SELECT FROM community_image_objects WHERE object_path=$1",["community/"+avatarId+".webp"])).rowCount).toBe(1);
  } finally { await visitor.close(); await db.end(); }
});

test("replies, notices, receipts, blocking and private bookmarks respect publication", async ({context,syntheticAccount,baseURL}) => {
  test.skip(!enabled);
  const api = context.request;
  const db = new Pool({connectionString:url,max:1});
  const expectedUserId = syntheticAccount.userId;
  const headers = { Origin:baseURL!, "X-Expected-User-Id":expectedUserId };
  const act = (action:string,values:object) => api.post(me+"?action="+action,{headers,data:{expectedUserId,...values}});
  const tab = async (name:string) => {
    const response = await api.get(me+"?tab="+name,{headers});
    expect(response.status()).toBe(200);
    return response.json();
  };
  const inbox = () => tab("notifications");
  const [other,post,notice,comment,root,reply] = Array.from({length:6},()=>randomUUID());
  try {
    expect(await inbox()).toMatchObject({items:[],preferences:{notice:false,reply:true}});
    expect((await act("preferences",{notice:true,reply:true})).status()).toBe(200);
    await db.query("INSERT INTO auth_users(id,name,email) VALUES ($1,'Secret',$2)",[other,other+"@example.invalid"]);
    const {rows:[{public_id:publicId}]} = await db.query("INSERT INTO community_profiles(user_id,alias,rules_version,nickname) VALUES ($1,'Loop-000000000099','test','Other') RETURNING public_id",[other]);
    await db.query(`INSERT INTO community_posts(id,author_id,locale,title,body,status,evidence_urls,pinned,pinned_at)
      VALUES ($1,$2,'ko','My post','Synthetic fixture only.','published','[]',false,NULL),
        ($3,$4,'ko','Notice','Synthetic fixture only.','published','[]',true,now())`,[post,expectedUserId,notice,other]);
    await db.query(`INSERT INTO community_comments(id,post_id,author_id,kind,body,status,reply_to)
      VALUES ($1,$2,$3,'opinion','Response','published',NULL),($4,$5,$6,'opinion','Comment','published',NULL),
      ($7,$5,$3,'opinion','New reply','published',$4)`,[comment,post,other,root,notice,expectedUserId,reply]);
    await db.query("INSERT INTO community_post_actions(post_id,user_id,action) VALUES ($1,$2,'bookmark'),($1,$2,'recommend')",[notice,expectedUserId]);
    expect((await tab("posts")).items[0].id).toBe(post);
    expect((await tab("comments")).items[0].id).toBe(root);
    expect((await tab("bookmarks")).items[0].id).toBe(notice);
    expect(await inbox()).toMatchObject({unreadCount:3,items:expect.arrayContaining([expect.objectContaining({id:notice,kind:"notice"}),expect.objectContaining({id:reply,kind:"reply"})])});
    expect((await act("read",{id:root})).status()).toBe(404);
    for (let i=0;i<2;i++) expect((await act("read",{id:comment})).status()).toBe(200);
    expect((await inbox()).unreadCount).toBe(2);
    const detail = async () => (await api.get(posts+"/"+post)).json();
    expect((await detail()).comments[0]).toMatchObject({publicId,alias:"Other"});
    expect((await act("block",{publicId,blocked:true})).status()).toBe(200);
    expect((await tab("blocked")).items).toEqual([{publicId,nickname:"Other"}]);
    expect((await detail()).comments).toEqual([]);
    const respond = (postId:string,extra:object={}) => api.post(posts+"/"+postId+"/comments",{
      headers,data:{expectedUserId,body:"Synthetic reply",acceptRules:true,...extra},
    });
    expect((await respond(notice)).status()).toBe(404);
    expect((await respond(post,{replyTo:comment})).status()).toBe(404);
    for (const name of ["bookmarks","notifications","comments"]) expect((await tab(name)).items).toEqual([]);
    for (const path of [posts+"/"+notice,profiles+publicId]) expect((await api.get(path)).status()).toBe(404);
    expect(await (await api.get(posts+"?summary=1")).text()).not.toContain(notice);
    expect(await (await api.get("/api/community/popular")).text()).not.toContain(notice);
    expect((await act("read",{id:notice})).status()).toBe(404);
    expect((await act("block",{publicId,blocked:false})).status()).toBe(200);
    expect((await inbox()).unreadCount).toBe(2);
    await db.query("INSERT INTO community_blocks(user_id,blocked_id) VALUES ($1,$2)",[other,expectedUserId]);
    expect((await respond(notice)).status()).toBe(404);
    expect((await inbox()).items).toEqual([]);
    await db.query("DELETE FROM community_blocks WHERE user_id=$1",[other]);
    await db.query("UPDATE community_posts SET status='hidden' WHERE id=$1",[notice]);
    expect(await inbox()).toMatchObject({items:[{id:comment,read:true}],unreadCount:0});
    expect((await tab("bookmarks")).items).toEqual([]);
    for (const reply of [false,true]) expect((await act("preferences",{notice:false,reply})).status()).toBe(200);
    expect((await inbox()).items).toEqual([]);
    await act("block",{publicId,blocked:true});
    await db.query("DELETE FROM auth_users WHERE id=$1",[other]);
    expect((await tab("blocked")).items).toEqual([]);
    expect((await db.query("SELECT FROM community_notification_reads WHERE user_id=$1",[expectedUserId])).rowCount).toBe(0);
  } finally { await db.query("DELETE FROM auth_users WHERE id=$1",[other]); await db.end(); }
});

test("K09 connects to the profile editor, public author card and notification settings", async ({
  context,baseURL,page,syntheticAccount,
}) => {
  test.skip(!enabled);
  test.setTimeout(60000);
  const copy = getCommunityMemberMessages("ko");
  const guest = getCommunityGuestMessages("ko");
  const headers = {Origin:baseURL!,"X-Expected-User-Id":syntheticAccount.userId};
  await context.addCookies([{name:"brawl-locale",value:"ko",url:baseURL!}]);
  await page.setViewportSize({width:360,height:800});
  await page.goto("/community");
  const button = (name:string) => page.getByRole("button",{name,exact:true});
  await button(copy.edit).click();
  const editor = page.getByRole("region",{name:copy.edit});
  await editor.getByRole("textbox",{name:guest.alias}).fill("별빛 친구");
  await editor.getByRole("textbox",{name:copy.bio}).fill("맵 탐험가");
  await editor.getByRole("textbox",{name:copy.playerTag}).fill("#PPPPP");
  const options = editor.getByRole("group",{name:copy.visibility});
  await options.getByRole("checkbox",{name:copy.bio}).check();
  const image = await sharp({create:{width:360,height:200,channels:3,background:"blue"}}).png().toBuffer();
  await page.locator('input[type="file"]').first().setInputFiles({name:"test.png",mimeType:"image/png",buffer:image});
  await expect(button(copy.removePhoto)).toBeVisible();
  await options.getByRole("checkbox",{name:copy.photo}).check();
  await editor.getByRole("button",{name:guest.save}).click();
  await expect(editor.getByText(copy.saved)).toBeVisible();
  const profile = await (await context.request.get(me,{headers})).json();
  expect(profile.visibility).toMatchObject({avatar:true,bio:true,playerTag:false});
  expect(profile.draft.avatarId).toBeTruthy();
  const post = await context.request.post(posts,{headers,data:{expectedUserId:syntheticAccount.userId,
    acceptRules:true,locale:"ko",title:"테스트 게시글",body:"테스트 계정으로 작성한 게시글입니다."}});
  expect(post.status()).toBe(201);
  const id = (await post.json()).id;
  await button(copy.activity).click();
  const activity = page.getByRole("region",{name:copy.activity});
  await expect(activity.getByText("테스트 게시글")).toBeVisible();
  await activity.getByRole("tab",{name:copy.notifications}).click();
  const notice = activity.getByRole("checkbox",{name:copy.notice});
  await expect(notice).not.toBeChecked();
  await notice.click();
  await expect(notice).toBeChecked();
  await expect.poll(async()=> (await (await context.request.get(me+"?tab=notifications",{headers})).json()).preferences.notice).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  // Post JSON can win the race against session hydration. Do not let the
  // reader open a panel that would then disappear when the viewer changes.
  let release!:()=>void;
  const pending = new Promise<void>(resolve=>{release=resolve;});
  await page.route("**/api/account",async route=>{await pending;await route.continue();});
  try {
    await page.goto("/community/"+id,{waitUntil:"domcontentloaded"});
    await expect(page.getByRole("heading",{name:"테스트 게시글"})).toBeVisible();
    await expect(button(copy.profile)).toHaveCount(0,{timeout:1000});
  } finally {release();}
  await button(copy.profile).click();
  const profileCard = page.getByRole("region",{name:copy.profile});
  await expect(profileCard.getByText("맵 탐험가")).toBeVisible();
  await expect(profileCard).not.toContainText("#PPPPP");
  await expect(profileCard.locator("img")).toHaveJSProperty("naturalWidth",192);
});
