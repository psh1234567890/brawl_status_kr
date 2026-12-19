import { Client } from "pg";
import { PgDialect } from "drizzle-orm/pg-core";
import { expect, it, vi } from "vitest";
import { buildCounterStatsQuery, buildTeamCompStatsQuery, buildTeamMapsQuery } from "./metaStats";

vi.mock("../db", () => ({ db: {} }));
const url = process.env.PARTICIPANT_INDEX_TEST_URL;
if (url) {
  const u = new URL(url);
  if (u.hostname !== "127.0.0.1" || u.pathname !== "/brawloop_index_restore_test" ||
      u.search || !["postgres:", "postgresql:"].includes(u.protocol)) throw new Error("Unsafe fixture target");
}

// Run on a restored synthetic dump only. Always roll back both DDL operations.
it.skipIf(!url)("compares participant indexes, query results, content and rollback", async () => {
  const db = new Client({ connectionString: url });
  await db.connect();
  const sizes = async () => (await db.query(`SELECT pg_indexes_size('public.battle_team_participants')::int AS bytes,
    coalesce(pg_relation_size(to_regclass('public.participant_time_brin')),0)::int AS brin`)).rows[0];
  const digest = async () => {
    const rows = [];
    for (const table of ["battle_logs", "battle_team_participants", "battle_identities", "auth_users"]) {
      rows.push((await db.query(`SELECT count(*)::int AS n,
        md5(string_agg(md5(to_jsonb(t)::text), '' ORDER BY id)) AS digest FROM public.${table} t`)).rows[0]);
    }
    return rows;
  };
  const dialect = new PgDialect();
  const queries = [buildTeamMapsQuery(), buildCounterStatsQuery("B21", "compact-v1"),
    buildTeamCompStatsQuery("", "compact-v1")].map(builder => dialect.sqlToQuery(builder));
  async function sample(label: string, count: number) {
    const output = [];
    for (const [i, q] of queries.entries()) {
      const sql = q.sql.replace(/now\(\)/g, "timestamptz '2026-05-08T00:00:00Z'");
      const run = async () => (await db.query(sql, q.params)).rows;
      const expected = await run();
      expect(expected.length).toBeGreaterThan(0);
      output.push(expected);
      const samples = [];
      for (let j = 0; j < count; j++) {
        const start = performance.now();
        const rows = await run();
        samples.push(performance.now() - start);
        expect(rows).toEqual(expected);
      }
      if (count) console.log(label, i, samples.sort((a, b) => a-b)[Math.floor(count / 2)]);
    }
    return output;
  }
  try {
    await db.query("ANALYZE public.battle_team_participants");
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    await db.query("SET LOCAL max_parallel_workers_per_gather = 0");
    const before = await sizes();
    const data = await digest();
    expect(data.map(r => r.n)).toEqual([128770, 546956, 122892, 40]);
    const stats = await sample("before", 7);
    await db.query(`
      CREATE INDEX participant_time_brin ON public.battle_team_participants
        USING brin (battle_timestamp) WITH (pages_per_range=16);
      DROP INDEX public.battle_team_participants_timestamp_idx;
      DROP INDEX public.battle_team_participants_battle_id_idx;
    `);
    const after = await sizes();
    console.log({ before, after, saved: before.bytes - after.bytes });
    expect(after.bytes).toBeLessThan(before.bytes);
    expect(await sample("after", 7)).toEqual(stats);
    expect(await digest()).toEqual(data);
    await db.query("ROLLBACK");
    expect(await sizes()).toEqual(before);
    expect(await sample("restored", 0)).toEqual(stats);
    expect(await digest()).toEqual(data);
  } finally {
    // Closing also rolls back any transaction left open by a failed assertion.
    await db.end();
  }
}, 180000);
