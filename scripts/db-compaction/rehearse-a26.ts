// Disposable compact-v1 restore only. No production credentials, exports or DML.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Client } from "pg";
import { PgDialect } from "drizzle-orm/pg-core";
import { buildCounterStatsQuery, buildMapMetaStatsQuery, buildTeamCompStatsQuery, buildTeamMapsQuery } from "../../src/server/metaStats";

// All variants keep unique constraints. Replace either single-column lookup
// only when an existing unique index has exactly that leading column.
const variant = process.argv[2] ?? "space";
assert(["space", "keep-battle", "keep-time"].includes(variant));
const originals = [
  "battle_team_participants_brawler_timestamp_idx", "battle_team_participants_map_timestamp_idx",
  ...(variant === "keep-battle" ? [] : ["battle_team_participants_battle_id_idx"]),
  ...(variant === "keep-time" ? [] : ["battle_team_participants_timestamp_idx"]),
  ...(variant === "space" ? [] : ["battle_logs_player_tag_idx"]),
];
const choices = [
  ["a26_brawler", "btree (brawler_name)"], ["a26_map", "btree (map)"],
];
if (variant !== "keep-time") {
  choices.push(["a26_time", variant === "space" ?
    "brin (battle_timestamp) WITH (pages_per_range=16)" : "brin (battle_timestamp) WITH (pages_per_range=8)"]);
}
const tables = ["battle_logs", "battle_team_participants", "battle_identities"];
const dialect = new PgDialect();
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const dbUrl = new URL(process.env.A26_DB ?? "");
assert(/^postgres(ql)?:$/.test(dbUrl.protocol) && dbUrl.hostname === "127.0.0.1" &&
  dbUrl.pathname === "/a26_test" && !dbUrl.search && !dbUrl.hash);
const client = new Client({ connectionString: dbUrl.href, ssl: false });
async function run() {
  await client.connect();
  const query = async (sql: string, params: unknown[] = []) => (await client.query(sql, params)).rows;
  const [check] = await query(`SELECT current_database()='a26_test' AND inet_server_addr()='127.0.0.1' AND
    to_regclass('public.auth_users') IS NULL AND to_regclass('public.battle_identities') IS NOT NULL AS safe`);
  assert(check.safe);
  await query("SET search_path=pg_catalog,public");
  await query("SET timezone='UTC'");
  await query("SET lock_timeout='3s'");
  await query("SET statement_timeout='60s'");
  await query("SET max_parallel_workers_per_gather=0");
  const [params] = await query(`SELECT
    (SELECT map FROM battle_team_participants GROUP BY map ORDER BY count(*) DESC,map LIMIT 1) AS map,
    (SELECT brawler_name FROM battle_team_participants GROUP BY brawler_name ORDER BY count(*) DESC,brawler_name LIMIT 1) AS brawler,
    (SELECT player_tag FROM battle_logs GROUP BY player_tag ORDER BY count(*) DESC,player_tag LIMIT 1) AS tag`);
  const reports = Object.entries({
    counters: buildCounterStatsQuery(params.brawler, "compact-v1"),
    mapTeams: buildTeamCompStatsQuery(params.map, "compact-v1"),
    maps: buildTeamMapsQuery(), meta: buildMapMetaStatsQuery(),
  }).map(([key, stmt]) => {
    const { sql, params } = dialect.sqlToQuery(stmt);
    return {key, sql: sql.replaceAll("now()", "timestamptz '2026-12-28 01:57:18+00'"), params};
  });
  reports.unshift({key:"profile", sql:"SELECT mode,map,brawler_name,result,rank,trophy_change FROM battle_logs WHERE player_tag=$1 ORDER BY battle_timestamp DESC,id DESC LIMIT 25",params:[params.tag]});
  const definitions = () => query("SELECT indexname,indexdef FROM pg_indexes WHERE schemaname='public' AND tablename=ANY($1) ORDER BY indexname",[tables]);
  const initial = await definitions();
  assert(initial.some(i=>i.indexdef.startsWith("CREATE UNIQUE INDEX") && i.indexdef.endsWith("(player_tag, battle_id)")));
  const restore = initial.filter(row => originals.includes(row.indexname));
  assert.equal(restore.length, originals.length);
  assert(initial.some(i => i.indexdef.startsWith("CREATE UNIQUE INDEX") && i.indexdef.endsWith("(battle_id, team_index, player_tag)")));
  const sample = async (phase: string) => {
    const sizes = await query(`SELECT relname,pg_total_relation_size(oid)::int AS bytes FROM pg_class
      WHERE relnamespace='public'::regnamespace AND (relname=ANY($1) OR relkind='i') ORDER BY relname`,[tables]);
    const database = (await query("SELECT pg_database_size(current_database()) AS n"))[0].n;
    const content = [];
    for(const table of tables) {
      const [row] = await query(`SELECT count(*)::int AS n,encode(sha256(convert_to(string_agg(
        encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex'),'' ORDER BY id),'UTF8')),'hex') AS digest FROM public.${table} t`);
      content.push(row);
    }
    const aggregate: Record<string, string> = {};
    const latency: Record<string, number[]> = {};
    for(const {key,sql,params} of reports) {
      const read = async () => query(sql,params);
      const data = await read();
      aggregate[key] = hash(data.map(row=>JSON.stringify(row)).sort());
      const ms = [];
      for(let i=0;i<10;i++) {
        const start = performance.now();
        await read();
        ms.push(Number((performance.now()-start).toFixed(2)));
      }
      ms.sort((a,b)=>a-b);
      latency[key]=[ms[4],ms[8]];
    }
    const total = sizes.filter(r=>tables.includes(r.relname)).reduce((s,r)=>s+r.bytes,0);
    console.log(JSON.stringify({variant, phase, database, total, sizes, counts:content.map(r=>r.n), latency}));
    return {content,aggregate};
  };
  const before = await sample("before");
  await query("BEGIN");
  for(const [name,expr] of choices) await query("CREATE INDEX "+name+" ON public.battle_team_participants USING "+expr);
  for(const name of originals) await query("DROP INDEX public."+name);
  await query("COMMIT");
  try {
    assert.deepEqual(await sample("candidate"), before);
  } finally {
    await query("BEGIN");
    for(const row of restore) await query(row.indexdef);
    for(const [name] of choices) await query("DROP INDEX public."+name);
    await query("COMMIT");
  }
  assert.deepEqual(await definitions(),initial);
  assert.deepEqual(await sample("restored"),before);
  console.log("PASS: row digests, aggregates, original index definitions and rollback");
}
run().catch(e=>{console.error("Rehearsal failed",e.code ?? e.name);process.exitCode=1;}).finally(()=>client.end());
