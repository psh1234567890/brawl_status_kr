import dotenv from "dotenv";
import pg from "pg";
import { inspectBattleLayout } from "./battle-storage-inspect.mjs";

dotenv.config({ path: ".env.local" });

const { Pool } = pg;
const pool = new Pool({
  connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
});

const layout = await inspectBattleLayout(pool);
console.log("Battle storage layout:", layout.name);
const { rows } = await pool.query(`
  SELECT
    count(*)::int AS total,
    count(*) FILTER (WHERE ${layout.key} IS NULL)::int AS missing_fingerprint,
    count(*) FILTER (WHERE battle_timestamp IS NULL)::int AS missing_timestamp,
    count(*) FILTER (WHERE battle_detail_json IS NULL)::int AS missing_json,
    count(*) FILTER (WHERE brawler_id IS NULL)::int AS missing_brawler_id,
    count(*) FILTER (
      WHERE mode IN ('soloShowdown', 'duoShowdown', 'trioShowdown')
        AND result = 'draw'
        AND rank IS NULL
    )::int AS unresolved_showdown_without_rank
  FROM battle_logs
`);

console.log(JSON.stringify(rows[0], null, 2));

const missingBrawlers = await pool.query(`
  SELECT brawler_name, count(*)::int AS count
  FROM battle_logs
  WHERE brawler_id IS NULL
  GROUP BY brawler_name
  ORDER BY count(*) DESC
`);
const showdownDraws = await pool.query(`
  SELECT mode, rank, count(*)::int AS count
  FROM battle_logs
  WHERE mode IN ('soloShowdown', 'duoShowdown', 'trioShowdown')
    AND result = 'draw'
    AND rank IS NULL
  GROUP BY mode, rank
  ORDER BY mode, rank
`);

console.log("Missing brawler IDs:", JSON.stringify(missingBrawlers.rows, null, 2));
console.log("Showdown draws:", JSON.stringify(showdownDraws.rows, null, 2));

const playerCoverage = await pool.query(`
  SELECT
    count(DISTINCT player_tag)::int AS unique_tags,
    coalesce(max(tag_rows), 0)::int AS max_rows_per_tag
  FROM (
    SELECT player_tag, count(*)::int AS tag_rows
    FROM battle_logs
    GROUP BY player_tag
  ) grouped
`);
const metaCoverage = await pool.query(`
  SELECT
    count(*)::int AS total_map_brawler_groups,
    count(*) FILTER (WHERE plays >= 5)::int AS qualified_map_brawler_groups,
    count(*) FILTER (WHERE plays < 5)::int AS hidden_low_sample_groups
  FROM (
    SELECT map, brawler_name, count(*)::int AS plays
    FROM battle_logs
    WHERE brawler_name <> 'Unknown'
    GROUP BY map, brawler_name
  ) groups
`);

const indexCoverage = await pool.query(`
  SELECT indexname
  FROM pg_indexes
  WHERE tablename = 'battle_logs'
`);
const existingIndexes = new Set(indexCoverage.rows.map((row) => row.indexname));
const requiredIndexes = [
  "battle_logs_player_time_unique",
  ...(layout.name === "compact-v1" ? ["battle_logs_player_battle_unique", "battle_logs_battle_id_idx"] : [
    "battle_logs_player_fingerprint_unique", "battle_logs_battle_fingerprint_idx",
  ]),
  "battle_logs_player_tag_idx",
  "battle_logs_map_brawler_idx",
  "battle_logs_battle_timestamp_idx",
];

console.log("Player coverage:", JSON.stringify(playerCoverage.rows[0], null, 2));
console.log("Meta coverage:", JSON.stringify(metaCoverage.rows[0], null, 2));
console.log(
  "Missing indexes:",
  JSON.stringify(requiredIndexes.filter((name) => !existingIndexes.has(name)), null, 2),
);
await pool.end();
