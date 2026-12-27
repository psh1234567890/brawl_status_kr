import { createHmac, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { test, expect } from "./fixtures/auth";

const url = process.env.DATABASE_URL;
if (url && (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname) ||
    !new URL(url).pathname.endsWith("_test"))) throw new Error("Disposable local database required");
test.skip(!url || process.env.COMMUNITY_GUEST_UI_TEST !== "1");
const enabled = process.env.COMMUNITY_GROWTH_ENABLED === "1";
const path = "/api/community/growth?period=day";

test("growth requires flag, exact account, completed onboarding and a single valid period", async ({context, request, syntheticAccount}) => {
  const api = context.request;
  const headers = { "X-Expected-User-Id": syntheticAccount.userId };
  if (!enabled) {
    expect((await api.get(path, {headers})).status()).toBe(404);
    expect((await request.get("/api/community/participation")).status()).toBe(404);
    expect(await (await api.get("/api/account")).json()).not.toHaveProperty("communityGrowthEnabled");
    return;
  }
  expect((await request.get(path)).status()).toBe(401);
  expect((await api.get(path)).status()).toBe(403);
  for (const endpoint of [path, "/api/community/participation", "/api/community/ratings?modeId=0"]) {
    expect((await api.get(endpoint, { headers: { "X-Expected-User-Id": randomUUID() } })).status()).toBe(403);
  }
  for (const suffix of ["&period=week", "&admin=1", "s"]) {
    expect((await api.get(path + suffix, {headers})).status()).toBe(400);
  }
  expect(await (await api.get("/api/account")).json()).toMatchObject({communityGrowthEnabled: true});
  const result = await api.get(path, {headers});
  expect(result.headers()["cache-control"]).toContain("no-store");
  expect(await result.json()).toMatchObject({ battles: null, progress: { points: 0, badges: [] } });
  const db = new Pool({ connectionString: url, max: 1 });
  try {
    const scope = "community-growth-user-minute";
    const hash = createHmac("sha256",process.env.ACCOUNT_RATE_LIMIT_SECRET!).update(scope).update("\0").update(syntheticAccount.userId).digest("hex");
    await db.query(`INSERT INTO account_rate_limits(scope,subject_hash,window_start,request_count,expires_at)
      SELECT $1::text, $2::text, date_trunc('minute',now()) + n * interval '1 minute', 30, now() + interval '60 minutes'
      FROM generate_series(0,1) n ON CONFLICT(scope,subject_hash,window_start) DO UPDATE SET request_count=30`, [scope,hash]);
    expect((await api.get(path, {headers})).status()).toBe(429);
    await db.query("UPDATE auth_users SET onboarding_completed_at=NULL WHERE id=$1", [syntheticAccount.userId]);
    expect((await api.get(path, {headers})).status()).toBe(428);
  } finally { await db.end(); }
});

test("approved days and trusted badges, Korean battle boundaries, duplicates and incomplete records", async ({context, syntheticAccount}) => {
  test.skip(!enabled);
  const id = syntheticAccount.userId;
  const other = randomUUID();
  const headers = { "X-Expected-User-Id": id };
  const db = new Pool({ connectionString: url, max: 1 });
  const get = async (period = "day") => {
    const result = await context.request.get("/api/community/growth?period=" + period, {headers});
    expect(result.status()).toBe(200);
    return result.json();
  };
  try {
    await db.query(`CREATE SCHEMA IF NOT EXISTS analytics_private;
      CREATE TABLE IF NOT EXISTS analytics_private.usage_admin_allowlist(user_id uuid PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS battle_logs(player_tag text, battle_time text, battle_timestamp timestamptz,
        mode text, brawler_name text, result text, trophy_change int, battle_detail_json jsonb)`);
    await db.query("INSERT INTO community_profiles(user_id,alias,rules_version) VALUES ($1,'Loop-ACD001ABCDEF','test')", [id]);
    await db.query(`INSERT INTO community_posts(id,author_id,locale,title,body,evidence_urls,status,category,created_at,reviewed_at,report_flags)
      SELECT gen_random_uuid(), $1,'en','Test','An example reviewed post.','[]', CASE WHEN n=4 THEN 'hidden' ELSE 'published' END,
        CASE WHEN n=0 THEN 'guide' ELSE 'free' END, '2026-12-01 14:59:59+00'::timestamptz +
        CASE WHEN n<2 THEN interval '0' WHEN n=2 THEN interval '1 second' ELSE n * interval '1 day' END,
        CASE WHEN n<>3 THEN now() END, CASE WHEN n=5 THEN 1 ELSE 0 END FROM generate_series(0,5) n`, [id]);
    await db.query(`INSERT INTO community_comments(id,post_id,author_id,kind,body,status,reviewed_at)
      SELECT gen_random_uuid(),id,author_id,'opinion','My own reply','published',now() FROM community_posts WHERE author_id=$1`, [id]);
    expect((await get()).progress).toMatchObject({ activeDays: 2, points: 20, level: 1, badges: ["guide"] });
    await db.query("UPDATE community_posts SET report_flags=1 WHERE category='guide' AND author_id=$1", [id]);
    await db.query("INSERT INTO auth_users(id,name,email,email_verified) VALUES ($1,'Synthetic',$2,true)",[other,other+"@example.invalid"]);
    await db.query("INSERT INTO community_profiles(user_id,alias,rules_version) VALUES ($1,'Loop-ACD002ABCDEF','test')", [other]);
    const parent = randomUUID();
    await db.query(`INSERT INTO community_posts(id,author_id,locale,title,body,evidence_urls,status)
      VALUES ($1,$2,'en','Another post','Other member discussion','[]','published')`, [parent,other]);
    await db.query(`INSERT INTO community_comments(id,post_id,author_id,kind,body,status,created_at,reviewed_at)
      SELECT gen_random_uuid(),$1,$2,'opinion','Approved','published','2026-11-01'::date+n,now()
      FROM generate_series(0,4) n`, [parent,id]);
    expect((await get()).progress).toMatchObject({ activeDays:7, points:70, level:2, nextLevel:100, title:"regular",
      achievements:["first","sevenDays"], badges:[] });
    await db.query("UPDATE community_posts SET status='hidden' WHERE id=$1",[parent]);
    await db.query("INSERT INTO analytics_private.usage_admin_allowlist VALUES ($1)", [id]);
    await db.query("UPDATE auth_users SET default_player_tag='P28YQG' WHERE id=$1", [id]);
    const before = await get();
    expect(before.progress).toMatchObject({badges:["admin"],points:20});
    expect(before.battles.recent.games).toBe(0);
    const { previous, recent } = before.battles;
    await db.query(`INSERT INTO battle_logs
      SELECT tag,n::text, (d::date::timestamp AT TIME ZONE 'Asia/Seoul') + offset_seconds * interval '1 second',
        mode,'SHELLY',outcome,delta,detail::jsonb FROM (VALUES
        ('P28YQG',0,$1::text,-1,'gemGrab','victory',8,NULL),
        ('P28YQG',1,$1,0,'gemGrab','victory',8,NULL),
        ('P28YQG',2,$2,0,'gemGrab','draw',0,NULL),
        ('#P28YQG',2,$2,0,'gemGrab','draw',0,NULL),
        ('P28YQG',3,$3::text,-1,'gemGrab',NULL,NULL,NULL),
        ('P28YQG',4,$3,0,'gemGrab','defeat',-7,NULL),
        ('P28YQG',5,$2,1,'gemGrab','victory',4,'{"battle":{"type":"friendly"}}'),
        ('P28YQG',6,$2,2,'friendly','defeat',-1,NULL),
        ('PPP',7,$2,3,'gemGrab','victory',9,NULL),
        ('P28YQG',8,NULL,0,'gemGrab','victory',9,NULL)
      ) AS samples(tag,n,d,offset_seconds,mode,outcome,delta,detail)`, [previous.start,recent.start,recent.end]);
    const data = await get();
    expect(data.battles.previous).toMatchObject({ games: 1, trophyChange: 8, winRate: null });
    expect(data.battles.recent).toMatchObject({ games: 2, draws: 1, missingTrophies: 1, unknown: 1, trophyChange: null });
    expect(data.battles.modes).toMatchObject([{ name: "gemGrab", rank: null, games: 2 }]);
    expect(data.battles.brawlers).toMatchObject([{ name: "SHELLY", rank: null, games: 2 }]);
    expect(JSON.stringify(data)).not.toContain("P28YQG");
    expect((await get("week")).battles.buckets).toHaveLength(8);
    expect((await get("month")).battles.buckets).toHaveLength(6);
  } finally {
    await db.query("DELETE FROM auth_users WHERE id=$1", [other]);
    await db.query("DELETE FROM analytics_private.usage_admin_allowlist WHERE user_id=$1", [id]);
    await db.end();
  }
});
