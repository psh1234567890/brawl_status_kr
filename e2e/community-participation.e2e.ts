import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import sharp from "sharp";
import { test, expect } from "./fixtures/auth";

const url = process.env.DATABASE_URL;
if (url && (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname) ||
    !new URL(url).pathname.endsWith("_test"))) throw new Error("Disposable local database required");
test.skip(!url || process.env.COMMUNITY_GUEST_UI_TEST !== "1");
const enabled = process.env.COMMUNITY_PARTICIPATION_ENABLED === "1";
const posts = "/api/community/posts";
const tiers = "/api/community/tiers";
const ratings = "/api/community/ratings";
const scope = { season:7, patch:2, modeId:0 };
const options = [{label:"Left"}, {label:"Right"}];
const poll = () => ({options,maxChoices:1,endsAt:new Date(Date.now()+3600000).toISOString()});
const brawler = () => {
  const routes = JSON.parse(readFileSync(".next/prerender-manifest.json","utf8")).routes;
  return Number(Object.keys(routes).find(path => /^\/en\/brawlers\/\d+$/.test(path))!.split("/").pop());
};

test("feature stays closed and existing posts still work", async ({context,syntheticAccount,baseURL}) => {
  test.skip(enabled);
  const api = context.request;
  const headers = { Origin:baseURL! };
  for (const path of [ratings,tiers]) {
    expect((await api.get(path+"?modeId=0")).status()).toBe(404);
    expect((await api.put(path,{headers,data:{}})).status()).toBe(404);
  }
  const data = {expectedUserId:syntheticAccount.userId,locale:"ko",title:"투표",body:"테스트",acceptRules:true};
  expect((await api.post(posts,{headers,data:{...data,poll:poll()}})).status()).toBe(403);
  const normal = await api.post(posts,{headers,data});
  expect(normal.status()).toBe(201);
  const path = posts+"/"+(await normal.json()).id;
  expect(await (await api.get(path)).json()).not.toHaveProperty("poll");
  expect((await api.put(path+"/vote",{headers,data:{}})).status()).toBe(404);
});

test("image poll, concurrent replay, deadline and withdrawal", async ({context,request,syntheticAccount,baseURL}) => {
  test.skip(!enabled);
  const db = new Pool({connectionString:url,max:1});
  const api = context.request;
  const expectedUserId = syntheticAccount.userId;
  const headers = { Origin:baseURL!, "X-Expected-User-Id":expectedUserId };
  const create = (extra:object) => api.post(posts,{headers,data:{expectedUserId,locale:"en",acceptRules:true,
    title:"Which lane?", body:"Choose a lane for this map.",...extra}});
  try {
    expect(await (await api.get("/api/account")).json()).toMatchObject({communityParticipationEnabled:true});
    const imageIds:string[] = [];
    for (const background of ["red","blue"]) {
      const data = await sharp({create:{width:192,height:192,channels:3,background}}).png().toBuffer();
      const image = await api.post("/api/community/images",{headers:{...headers,"Content-Type":"image/png"},data});
      expect(image.status()).toBe(201);
      imageIds.push((await image.json()).id);
    }
    const imagePoll = {...poll(),maxChoices:2,options:options.map((o,i)=>({...o,imageId:imageIds[i]}))};
    expect((await create({poll:imagePoll})).status()).toBe(400);
    const brawlerId = brawler();
    const response = await create({poll:imagePoll,imageIds,gameCard:{kind:"brawler",brawlerId},
      catalog:{brawlerIds:[brawlerId],brawlerTopic:"discussion"}});
    expect(response.status()).toBe(201);
    const id = (await response.json()).id;
    const path = posts+"/"+id;
    const vote = (selected:number[]) => api.put(path+"/vote",{headers,data:{expectedUserId,selected}});
    expect((await request.put(path+"/vote",{headers,data:{expectedUserId,selected:[0]}})).status()).toBe(401);
    expect((await vote([0,0])).status()).toBe(400);
    const votes = await Promise.all(Array.from({length:6},(_,i)=>vote(i%2?[1,0]:[0,1])));
    for (const result of votes) expect(await result.json()).toEqual({selected:[0,1]});
    expect((await vote([0])).status()).toBe(409);
    const visible = await request.get(path);
    expect(visible.headers()["cache-control"]).toContain("no-store");
    expect(await visible.json()).toMatchObject({poll:{...imagePoll,participants:1,selected:[],counts:[1,1],closed:false}});
    expect((await (await api.get(path)).json()).poll.selected).toEqual([0,1]);
    expect((await db.query("SELECT choices FROM community_ballots WHERE post_id=$1",[id])).rows).toEqual([{choices:3}]);
    const single = await create({poll:poll()});
    const singleId = (await single.json()).id;
    const singlePath = posts+"/"+singleId;
    const submit = (selected:number[]) => api.put(singlePath+"/vote",{headers,data:{expectedUserId,selected}});
    expect((await submit([0,1])).status()).toBe(400);
    const race = await Promise.all([submit([0]),submit([1])]);
    expect(race.map(r=>r.status()).sort()).toEqual([200,409]);
    const expired = (await (await create({poll:poll()})).json()).id;
    await db.query("UPDATE community_posts SET poll=jsonb_set(poll,'{endsAt}',to_jsonb('2020-01-01T00:00:00.000Z'::text)) WHERE id=$1",[expired]);
    const late = await api.put(posts+"/"+expired+"/vote",{headers,data:{expectedUserId,selected:[0]}});
    expect(late.status()).toBe(409);
    expect(await late.json()).toEqual({error:"POLL_CLOSED"});
    expect((await (await request.get(posts+"/"+expired)).json()).poll).toMatchObject({closed:true,participants:0});
    expect((await api.delete(path,{headers,data:{expectedUserId}})).status()).toBe(200);
    expect((await request.get(path)).status()).toBe(404);
    expect((await vote([0,1])).status()).toBe(404);
    expect(await (await api.get(path)).json()).not.toHaveProperty("poll");
    expect((await request.get("/api/community/images/"+imageIds[0])).status()).toBe(404);
  } finally { await db.end(); }
});

test("rating threshold, account isolation, revisions and revocable tier links", async ({context,request,syntheticAccount,baseURL}) => {
  test.skip(!enabled);
  const api = context.request;
  const db = new Pool({connectionString:url,max:1});
  const expectedUserId = syntheticAccount.userId;
  const headers = { Origin:baseURL!, "X-Expected-User-Id":expectedUserId };
  const put = (path:string, data:object) => api.put(path,{headers,data:{expectedUserId,scope,...data}});
  const brawlerId = brawler();
  const rating = {brawlerId,gearId:0,stars:4,balance:0};
  const others = Array.from({length:4},()=>randomUUID());
  const ownPath = tiers+"?modeId=0";
  const rows = {S:[brawlerId],A:[],B:[],C:[],D:[]};
  const getRatings = async (query="modeId=0") => (await request.get(ratings+"?"+query)).json();
  const share = (id:string) => request.get(tiers+"?shareId="+id);
  try {
    expect((await request.get(ownPath)).status()).toBe(401);
    expect((await api.get(ownPath)).status()).toBe(403);
    expect(await (await api.get(ownPath,{headers})).json()).toMatchObject({revision:0,shareId:null});
    expect((await put(ratings,{rating,expectedUserId:others[0]})).status()).toBe(403);
    expect((await put(ratings,{rating,scope:{...scope,patch:1}})).status()).toBe(409);
    expect((await put(ratings,{rating:{...rating,brawlerId:2147483647}})).status()).toBe(400);
    expect((await put(ratings,{rating:{...rating,stars:1}})).status()).toBe(200);
    for (const response of await Promise.all([put(ratings,{rating}),put(ratings,{rating})])) expect(response.status()).toBe(200);
    expect((await put(ratings,{rating:{brawlerId,gearId:62000001,stars:3}})).status()).toBe(200);
    expect(await getRatings()).toMatchObject({source:"community",scope,current:true,mine:[],minimum:5,
      items:[{participants:1,average:null,tier:null,balance:null},{participants:1,gearId:62000001,average:null}]});
    expect((await (await api.get(ratings+"?modeId=0")).json()).mine[0]).toEqual(rating);
    for (const user of others) {
      await db.query("INSERT INTO auth_users(id,name,email) VALUES ($1,'Test',$2)",[user,user+"@example.invalid"]);
      await db.query("INSERT INTO community_ratings VALUES (7,2,0,$1,0,$2,5,1)",[brawlerId,user]);
    }
    const result = await getRatings();
    expect(result.items[0]).toMatchObject({participants:5,average:4.8,tier:"S",balance:{weak:0,fair:1,strong:4}});
    expect(JSON.stringify(result)).not.toContain(expectedUserId);
    for (const query of ["season=7&patch=1&modeId=0","season=6&patch=2&modeId=0","modeId=1"]) {
      expect((await getRatings(query)).items).toEqual([]);
    }
    await db.query("DELETE FROM auth_users WHERE id=$1",[others[0]]);
    expect((await getRatings()).items[0]).toMatchObject({participants:4,average:null,tier:null,balance:null});
    const save = (revision:number, shared:boolean) => put(tiers,{rows,revision,shared});
    expect((await put(tiers,{rows,revision:0,shared:true,expectedUserId:others[1]})).status()).toBe(403);
    expect(await (await save(0,false)).json()).toEqual({scope,rows,revision:1,shareId:null});
    const race = await Promise.all([save(1,true),save(1,true)]);
    expect(race.map(r=>r.status()).sort()).toEqual([200,409]);
    const first = (await race.find(r=>r.ok())!.json()).shareId;
    const publicList = await share(first);
    expect(publicList.headers()["cache-control"]).toContain("no-store");
    expect(await publicList.json()).toEqual({scope,rows});
    const second = (await (await save(2,true)).json()).shareId;
    expect(second).not.toEqual(first);
    expect((await share(first)).status()).toBe(404);
    expect((await share(second)).status()).toBe(200);
    expect((await save(3,false)).status()).toBe(200);
    expect((await share(second)).status()).toBe(404);
    const third = (await (await save(4,true)).json()).shareId;
    await db.query("UPDATE community_tiers SET season=6 WHERE user_id=$1",[expectedUserId]);
    const old = {revision:5,scope:{...scope,season:6},rows};
    expect((await put(tiers,{...old,shared:true})).status()).toBe(409);
    expect((await put(tiers,{...old,shared:false})).status()).toBe(200);
    expect((await share(third)).status()).toBe(404);
    const last = (await (await save(0,true)).json()).shareId;
    await db.query("DELETE FROM auth_users WHERE id=$1",[expectedUserId]);
    expect((await share(last)).status()).toBe(404);
  } finally {
    await db.query("DELETE FROM auth_users WHERE id=ANY($1::uuid[])",[others]);
    await db.end();
  }
});
