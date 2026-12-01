import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Client } from "pg";
import { PgDialect } from "drizzle-orm/pg-core";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import type { BattleLogItem } from "../types/brawl";

vi.mock("server-only", () => ({}));
const testUrl = process.env.COMPACTION_TEST_DATABASE_URL;
const container = process.env.COMPACTION_TEST_CONTAINER;
const staged = process.env.COMPACTION_TEST_STAGED === "1";
if (testUrl || container) {
  const u = new URL(testUrl ?? "");
  if (u.hostname !== "127.0.0.1" || u.pathname !== "/brawl_compaction_test" ||
      !/^brawl-compaction-test-\d+$/.test(container ?? "")) throw new Error("Unsafe compaction test target");
  const writer = new URL(process.env.DATABASE_URL ?? "");
  if (writer.hostname !== u.hostname || writer.port !== u.port || writer.pathname !== u.pathname ||
      writer.username !== "brawl_netlify_writer") throw new Error("Unsafe compaction writer target");
}

describe.skipIf(!testUrl || !container)("compaction rehearsal on restored PostgreSQL", () => {
  const admin = new Client({ connectionString: testUrl });
  const dialect = new PgDialect();
  let db: typeof import("../db").db;
  let before: string[];
  let beforeStats: unknown[];
  let compact: string[];
  let storage: typeof import("./compactBattleStorage");
  let save: typeof import("./battleLogs").saveBattleLogs;
  let queries: typeof import("./metaStats");
  let dataStatus: typeof import("./dataStatus");
  let detect: typeof import("./battleStorageLayout").withDetectedBattleStorage;
  const stableNow = "2026-12-01T04:51:38Z";
  async function query(q: string, params?: unknown[]) {
    return (await admin.query(q, params)).rows;
  }
  async function apply(file: string, transaction = false) {
    const result = spawnSync("docker", ["exec","-i",container!,"psql","-X","-U","postgres",
      "-d","brawl_compaction_test","-v","ON_ERROR_STOP=1","-q", ...(transaction ? ["-1", "-f", "-"] : [])],
      { input: readFileSync(file), encoding: "utf8", timeout: 180_000, maxBuffer: 1_000_000 });
    if (result.status !== 0) throw new Error("Isolated SQL failed: " + result.stderr.slice(0, 1600));
  }
  async function logicalHashes(layout: "legacy" | "compact-v1") {
    const logs = layout === "legacy" ? "to_jsonb(t)-'battle_detail'" :
      "(to_jsonb(t)-'battle_id')||jsonb_build_object('battle_fingerprint',i.fingerprint)";
    const participants = layout === "legacy" ? "to_jsonb(t)" :
      "(to_jsonb(t)-'battle_id')||jsonb_build_object('battle_fingerprint',i.fingerprint)";
    const join = layout === "legacy" ? "" : " JOIN public.battle_identities i ON i.id=t.battle_id";
    const result = await query("SELECT (SELECT md5(coalesce(string_agg(md5((" + logs + ")::text),'' ORDER BY t.id),'')) FROM public.battle_logs t" + join + ") AS logs, (SELECT md5(coalesce(string_agg(md5((" + participants + ")::text),'' ORDER BY t.id),'')) FROM public.battle_team_participants t" + join + ") AS participants");
    return [result[0].logs, result[0].participants];
  }
  async function stats(layout: "legacy" | "compact-v1") {
    const builders = [queries.buildMapMetaStatsQuery(5), queries.buildCounterStatsQuery("SHELLY",layout),
      queries.buildTeamCompStatsQuery("",layout), queries.buildTeamMapsQuery(), dataStatus.buildDataStatusQuery(layout)];
    const results = [];
    for (const builder of builders) {
      const q = dialect.sqlToQuery(builder);
      // Pin the time window and make ties deterministic for cross-layout comparison.
      const sql = q.sql.replace(/now\(\)/g, "TIMESTAMPTZ '" + stableNow + "'")
        .replace("ORDER BY score DESC, plays DESC\n    LIMIT 50", "ORDER BY score DESC, plays DESC, brawler ASC\n    LIMIT 50")
        .replace("ORDER BY score DESC, plays DESC\n    LIMIT 80", "ORDER BY score DESC, plays DESC, map ASC, team ASC\n    LIMIT 80");
      const rows = await query(sql, q.params);
      results.push(rows.map(r=>JSON.stringify(r)).sort());
    }
    return results;
  }
  beforeAll(async () => {
    await admin.connect();
    db = (await import("../db")).db;
    storage = await import("./compactBattleStorage");
    save = (await import("./battleLogs")).saveBattleLogs;
    queries = await import("./metaStats");
    dataStatus = await import("./dataStatus");
    detect = (await import("./battleStorageLayout")).withDetectedBattleStorage;
  });
  afterAll(async () => { await admin.end(); if (db) await db.$client.end(); });
  it("preserves every logical row and five statistics query outputs after normalization", async () => {
    expect(await detect(false, async (_tx, layout) => layout)).toBe("legacy");
    before = await logicalHashes("legacy");
    beforeStats = await stats("legacy");
    let baseline = (await query("SELECT to_jsonb(s)-'refreshed_at' AS value FROM analytics_private.collection_status_snapshot s"))[0].value;
    if (staged) {
      await apply("scripts/db-compaction/drop-duplicate-battle-json.sql", true);
      await query("VACUUM (FULL, ANALYZE) public.battle_logs");
      expect(await detect(false, async (_tx, layout) => layout)).toBe("legacy-jsonb");
      expect(await logicalHashes("legacy")).toEqual(before);
      expect(await stats("legacy")).toEqual(beforeStats);
      const tag = "INTERMEDIATEFIXTURE";
      const item = {battleTime:"20261201T050000.123Z",event:{mode:"brawlBall",map:"JSONB fixture"},
        battle:{type:"ranked",result:"victory",teams:[
          [{tag:"#"+tag,brawler:{id:1,name:"SHELLY",power:11,trophies:500}}],
          [{tag:"#INTERMEDIATEOTHER",brawler:{id:2,name:"COLT",power:11,trophies:500}}]]}} as BattleLogItem;
      await Promise.all([save(tag,[item]), save(tag,[item])]);
      expect((await query("SELECT (SELECT count(*) FROM public.battle_logs WHERE map='JSONB fixture' AND battle_detail_json IS NOT NULL) AS logs,(SELECT count(*) FROM public.battle_team_participants WHERE map='JSONB fixture') AS participants"))[0]).toEqual({logs:"1",participants:"2"});
      await query("REFRESH MATERIALIZED VIEW analytics_private.collection_status_snapshot");
      baseline = (await query("SELECT to_jsonb(s)-'refreshed_at' AS value FROM analytics_private.collection_status_snapshot s"))[0].value;
      before = await logicalHashes("legacy");
      beforeStats = await stats("legacy");
      await apply("scripts/db-compaction/normalize-battle-identities.sql", true);
    } else {
      await apply("scripts/db-compaction/compact-rehearsal.sql");
    }
    expect(await detect(false, async (_tx, layout) => layout)).toBe("compact-v1");
    expect(await logicalHashes("compact-v1")).toEqual(before);
    expect(await stats("compact-v1")).toEqual(beforeStats);
    expect((await query("SELECT to_jsonb(s)-'refreshed_at' AS value FROM analytics_private.collection_status_snapshot s"))[0].value).toEqual(baseline);
    await query("REFRESH MATERIALIZED VIEW CONCURRENTLY analytics_private.meta_brawler_snapshot");
    await query("REFRESH MATERIALIZED VIEW CONCURRENTLY analytics_private.meta_brawler_quality_snapshot");
    const size = (await query("SELECT pg_total_relation_size('public.battle_logs')+pg_total_relation_size('public.battle_team_participants')+pg_total_relation_size('public.battle_identities') AS bytes"))[0].bytes;
    console.log("Compacted battle tables bytes:",size);
  }, 210_000);

  it("writes through the real application using only the constrained writer, deduplicates and ignores friendly battles", async () => {
    const tag = "COMPACTIONFIXTURE";
    const item = {battleTime:"20261201T045200.123Z",event:{mode:"brawlBall",map:"Compaction Fixture"},
      battle:{type:"ranked",result:"victory",teams:[
        [{tag:"#"+tag,brawler:{id:1,name:"SHELLY",power:11,trophies:500}}],
        [{tag:"#COMPACTIONOTHER",brawler:{id:2,name:"COLT",power:11,trophies:500}}]]}} as BattleLogItem;
    await save(tag,[item,{...item,battle:{...item.battle,type:"friendly"}}]);
    await Promise.all([save(tag,[item]),save(tag,[item])]);
    const rows = await query("SELECT (SELECT count(*) FROM public.battle_logs WHERE map='Compaction Fixture') AS logs,(SELECT count(*) FROM public.battle_team_participants WHERE map='Compaction Fixture') AS participants");
    expect(rows[0]).toEqual({logs:"1",participants:"2"});
    expect((await query("SELECT has_table_privilege('anon','public.battle_identities','SELECT') AS anon_read, has_table_privilege('authenticated','public.battle_identities','SELECT') AS auth_read, has_table_privilege('brawl_netlify_writer','public.battle_identities','UPDATE') AS writer_update, has_table_privilege('brawl_netlify_writer','public.battle_identities','DELETE') AS writer_delete"))[0]).toEqual({anon_read:false,auth_read:false,writer_update:false,writer_delete:false});
  },30_000);

  it("rolls back the whole compact batch on a participant failure", async () => {
    const fingerprint = "COMPACTION-ATOMIC-FAILURE";
    const log = {playerTag:"COMPACTIONFAIL",battleTime:"20261201T045201.123Z",battleTimestamp:new Date(stableNow),battleFingerprint:fingerprint,metaPerspectiveOnly:false,mode:"brawlBall",map:"Compaction Failure",brawlerName:"SHELLY",battleDetailJson:{battle:{type:"ranked"}}};
    const invalid = {battleFingerprint:fingerprint,mode:"brawlBall",map:"Compaction Failure",teamIndex:1,playerTag:null as unknown as string,brawlerName:"SHELLY",result:"victory"};
    await expect(storage.saveCompactBattleBatch([log],[invalid])).rejects.toThrow();
    expect((await query("SELECT count(*) AS n FROM public.battle_identities WHERE fingerprint=$1",[fingerprint]))[0].n).toBe("0");
    expect((await query("SELECT count(*) AS n FROM public.battle_logs WHERE player_tag='COMPACTIONFAIL'"))[0].n).toBe("0");
  });

  it("rolls back logically, including newly collected rows and live snapshot refresh", async () => {
    compact = await logicalHashes("compact-v1");
    const compactStats = await stats("compact-v1");
    await apply("scripts/db-compaction/rollback-rehearsal.sql");
    expect(await detect(false, async (_tx, layout) => layout)).toBe("legacy");
    expect(await logicalHashes("legacy")).toEqual(compact);
    expect(await stats("legacy")).toEqual(compactStats);
    expect((await query("SELECT count(*) AS n FROM public.battle_logs WHERE battle_detail::jsonb IS DISTINCT FROM battle_detail_json"))[0].n).toBe("0");
    expect((await query("SELECT count(*) AS n FROM public.battle_logs WHERE map='Compaction Fixture'"))[0].n).toBe("1");
    await query("REFRESH MATERIALIZED VIEW CONCURRENTLY analytics_private.collection_status_snapshot");
  },180_000);
});
