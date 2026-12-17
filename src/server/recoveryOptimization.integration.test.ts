import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { GET as stats } from "../app/api/player/db-stats/route";
import { GET as history } from "../app/api/player/history/route";
import { GET as summary } from "../app/api/player/summary/route";
import { consumeAccountRateLimits } from "./accountRateLimit";

const state = vi.hoisted(() => ({ db: {} }));
vi.mock("../db", () => ({ get db() { return state.db; } }));
vi.mock("server-only", () => ({}));
vi.mock("./rateLimit", () => ({ rejectRateLimitedRequest: () => null, getClientAddress: () => "fixture" }));

const url = process.env.OPTIMIZATION_TEST_DATABASE_URL;
if (url) {
  const parsed = new URL(url);
  if (!["postgresql:", "postgres:"].includes(parsed.protocol) ||
      parsed.hostname !== "127.0.0.1" || parsed.pathname !== "/brawloop_optimization_test") {
    throw new Error("Use the dedicated disposable loopback optimization database.");
  }
}

describe.skipIf(!url)("search and snapshot optimization in PostgreSQL", () => {
  const pool = new Pool({ connectionString: url, max: 8 });
  const tag = "9C82J8YPP";
  const request = (route: string) => new Request(`http://localhost/api/player/${route}?tag=${tag}`);

  beforeAll(async () => {
    vi.stubEnv("ACCOUNT_RATE_LIMIT_SECRET", "recovery-fixture-secret-not-for-deployment");
    state.db = drizzle(pool);
    await pool.query(`
      DROP SCHEMA IF EXISTS analytics_private CASCADE;
      DROP TABLE IF EXISTS public.account_rate_limits, public.battle_team_participants, public.battle_logs;
      DO $$ BEGIN
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
      END $$;
      CREATE SCHEMA analytics_private;
      CREATE TABLE account_rate_limits (
        scope text, subject_hash text, window_start timestamptz, request_count integer, expires_at timestamptz,
        PRIMARY KEY(scope, subject_hash, window_start)
      );
      CREATE TABLE battle_logs (
        id serial PRIMARY KEY, player_tag text, battle_time text, battle_timestamp timestamptz,
        battle_fingerprint text, map text, mode text, brawler_name text, brawler_id int,
        result text, trophy_change int, battle_detail_json jsonb, meta_perspective_only boolean,
        UNIQUE(player_tag,battle_time)
      );
      CREATE INDEX recovery_player_tag ON battle_logs(player_tag);
      CREATE TABLE battle_team_participants (
        mode text, map text, brawler_name text, brawler_id int, result text, battle_timestamp timestamptz
      );
      INSERT INTO battle_logs(player_tag,battle_time,battle_timestamp,battle_fingerprint,
        map,mode,brawler_name,brawler_id,result,trophy_change,battle_detail_json,meta_perspective_only)
      SELECT CASE WHEN i % 2 = 0 THEN '9C82J8YPP' ELSE '#9C82J8YPP' END, i::text,
        CASE WHEN i % 13 <> 0 THEN date_trunc('day', now()) - i * interval '1 day' + interval '15 hours' END,
        i::text, 'Map ' || i%3, 'Mode ' || i%3, 'Brawler ' || i%4, 1,
        CASE WHEN i%3=0 THEN 'victory' WHEN i%5=0 THEN 'draw' ELSE 'defeat' END, i%7-3,
        CASE WHEN i%11=0 THEN '{"battle":{"type":"friendly"}}'::jsonb END, true
      FROM generate_series(1,250) i;
      INSERT INTO battle_logs(player_tag,battle_time,map,mode,brawler_name)
      SELECT 'OTHER', i::text, 'Other map', 'Other mode', 'Other' FROM generate_series(1,5000) i;
    `);
    const snapshots = readFileSync("drizzle/0012_preaggregated_public_stats.sql", "utf8");
    await pool.query(snapshots.split("REVOKE ALL ON analytics_private.meta_brawler_snapshot")[0]);
    await pool.query(readFileSync("ops/db/recovery-collection-refresh.sql", "utf8"));
  });
  afterAll(async () => { vi.unstubAllEnvs(); await pool.end(); });

  it("matches both legacy responses and times 30 paired requests", async () => {
    const old = async () => {
      const [a,b] = await Promise.all([stats(request("db-stats")), history(request("history"))]);
      expect([a.status, b.status]).toEqual([200, 200]);
      return { stats: await a.json(), history: await b.json() };
    };
    const current = async () => {
      const result = await summary(request("summary"));
      expect(result.status).toBe(200);
      return result.json();
    };
    const normalize = (result: Awaited<ReturnType<typeof old>>) => ({
      stats: { ...result.stats, brawlers: result.stats.brawlers.sort((a: {name: string}, b: {name: string}) => a.name.localeCompare(b.name)) },
      history: {
        ...result.history,
        topModes: result.history.topModes.sort((a: {name: string}, b: {name: string}) => a.name.localeCompare(b.name)),
        topMaps: result.history.topMaps.sort((a: {name: string}, b: {name: string}) => a.name.localeCompare(b.name)),
      },
    });
    expect(normalize(await current())).toEqual(normalize(await old()));
    const samples = { legacy: [] as number[], candidate: [] as number[] };
    for (let i = 0; i < 30; i++) {
      if (i === 15) await pool.query("TRUNCATE account_rate_limits");
      for (const key of i % 2 ? ["legacy", "candidate"] as const : ["candidate", "legacy"] as const) {
        const started = performance.now();
        await (key === "legacy" ? old() : current());
        samples[key].push(performance.now() - started);
      }
    }
    for (const key of ["legacy", "candidate"] as const) {
      const ms = samples[key].sort((a,b) => a-b);
      console.log(key, { n: ms.length, mean: ms.reduce((a,b) => a+b)/ms.length, p50: (ms[14]+ms[15])/2, p95: ms[28] });
    }
  });

  it("keeps concurrent single-rule counters atomic, resets at the boundary and rolls back a failed multi-rule call", async () => {
    const time = vi.spyOn(Date, "now").mockReturnValue(60_000);
    const rule = { scope: "fixture-rate", subject: "fixture", maxRequests: 5, windowSeconds: 60 };
    try {
      const results = await Promise.all(Array.from({ length: 24 }, () => consumeAccountRateLimits([rule])));
      expect(results.filter(x => x.allowed)).toHaveLength(5);
      expect(results.filter(x => !x.allowed).every(x => x.retryAfter === 60)).toBe(true);
      time.mockReturnValue(120_000);
      await expect(consumeAccountRateLimits([rule, { ...rule, scope: "*" }])).rejects.toThrow("Invalid account rate limit");
      expect((await pool.query("SELECT count(*)::int AS n FROM account_rate_limits WHERE scope = 'fixture-rate'")).rows[0].n).toBe(1);
      expect(await consumeAccountRateLimits([rule])).toEqual({ allowed: true, retryAfter: 1 });
    } finally {
      time.mockRestore();
    }
  });

  it("refreshes late edits, skips empty conflicts, retries failure and preserves battle content", async () => {
    const refresh = async () => (await pool.query("SELECT analytics_private.refresh_collection_if_needed() AS changed")).rows[0].changed;
    const fingerprint = async () => (await pool.query("SELECT count(*) AS n, md5(string_agg(row_to_json(b)::text, '' ORDER BY id)) AS digest FROM battle_logs b")).rows[0];
    const original = await fingerprint();
    expect(await refresh()).toBe(true);
    expect(await refresh()).toBe(false);
    await pool.query("INSERT INTO battle_logs(player_tag,battle_time) VALUES ('OTHER','1000') ON CONFLICT DO NOTHING");
    expect(await refresh()).toBe(false);
    expect(await fingerprint()).toEqual(original);
    await pool.query("INSERT INTO battle_logs(player_tag,battle_time,battle_timestamp,map,brawler_name) VALUES ('LATE','late',now()-interval '3 months','Late map','Late brawler')");
    expect(await refresh()).toBe(true);
    await pool.query("UPDATE battle_logs SET map='Corrected late map' WHERE battle_time='late'");
    await pool.query("DROP INDEX analytics_private.collection_status_snapshot_pk");
    await expect(refresh()).rejects.toThrow();
    await pool.query("CREATE UNIQUE INDEX collection_status_snapshot_pk ON analytics_private.collection_status_snapshot(snapshot_id)");
    expect(await refresh()).toBe(true);
    await pool.query("DELETE FROM battle_logs WHERE battle_time='late'");
    expect(await refresh()).toBe(true);
    expect(await fingerprint()).toEqual(original);

    const writer = await pool.connect();
    try {
      await writer.query("BEGIN");
      await writer.query("TRUNCATE battle_logs");
      await writer.query("ROLLBACK");
      expect(await fingerprint()).toEqual(original);
      expect(await refresh()).toBe(false);

      await writer.query("BEGIN");
      await writer.query("SELECT pg_advisory_xact_lock(827912, 1)");
      await pool.query("INSERT INTO battle_logs(player_tag,battle_time,map,brawler_name) VALUES ('LATE','late','Pending','Late brawler')");
      expect(await refresh()).toBe(false);
      await writer.query("ROLLBACK");
      expect(await refresh()).toBe(true);
      await pool.query("DELETE FROM battle_logs WHERE battle_time='late'");
      expect(await refresh()).toBe(true);
      expect(await fingerprint()).toEqual(original);
    } finally {
      await writer.query("ROLLBACK").catch(() => {});
      writer.release();
    }
  });

  it("prunes only eligible completed jobs and expired records on repeated maintenance", async () => {
    const source = readFileSync("ops/db/recovery-retention.sql", "utf8");
    const [, prune, , expire] = source.split("$job$");
    const client = await pool.connect();
    try {
      await client.query(`
        DROP SCHEMA IF EXISTS cron CASCADE;
        DROP SCHEMA IF EXISTS account_safety CASCADE;
        CREATE SCHEMA cron;
        CREATE SCHEMA account_safety;
        CREATE TABLE cron.job(jobid int, jobname text);
        CREATE TABLE cron.job_run_details(runid int, jobid int, status text, end_time timestamptz);
        INSERT INTO cron.job VALUES (1, 'brawl-collection-snapshot-refresh'), (2, 'another-app');
        INSERT INTO cron.job_run_details VALUES
          (1,1,'succeeded',now()-interval '15 days'),
          (2,1,'failed',now()-interval '15 days'),
          (3,1,'failed',now()-interval '31 days'),
          (4,1,'running',null),
          (5,2,'succeeded',now()-interval '31 days');
        CREATE TABLE IF NOT EXISTS public.auth_sessions(id int, expires_at timestamptz);
        CREATE TABLE IF NOT EXISTS public.auth_verifications(LIKE public.auth_sessions);
        CREATE TABLE IF NOT EXISTS public.account_sync_receipts(LIKE public.auth_sessions);
        CREATE TABLE IF NOT EXISTS public.account_deletion_tombstones(LIKE public.auth_sessions);
        CREATE TABLE account_safety.deletion_ledger(LIKE public.auth_sessions);
        TRUNCATE public.auth_sessions, public.auth_verifications, public.account_sync_receipts, public.account_deletion_tombstones;
        INSERT INTO public.auth_sessions VALUES (1, now()-interval '1 day'), (2,now()+interval '1 day');
      `);
      const expected = (await client.query("SELECT * FROM public.auth_sessions WHERE id=2")).rows;
      for (let attempt = 0; attempt < 2; attempt++) {
        await client.query(prune);
        await client.query(expire);
        expect((await client.query("SELECT runid FROM cron.job_run_details ORDER BY runid")).rows)
          .toEqual([2,4,5].map(runid => ({ runid })));
        expect((await client.query("SELECT * FROM public.auth_sessions")).rows).toEqual(expected);
      }
    } finally {
      client.release();
    }
  });
});
