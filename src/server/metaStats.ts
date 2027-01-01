import { sql } from "drizzle-orm";
import { db } from "../db";
import { META_WINDOW_DAYS } from "../constants/meta";
import { getBattleStorageLayout, withDetectedBattleStorage, type BattleStorageLayout } from "./battleStorageLayout";

export const MINIMUM_META_PLAYS = 5;
export const MINIMUM_TEAM_PLAYS = 3;
export const META_SNAPSHOT_MAX_AGE_MS = 45 * 60_000;
export { META_WINDOW_DAYS };

type CounterRow = {
  brawler: string;
  plays: number | string;
  wins: number | string;
  winRate: number | string;
  score: number | string;
};

type TeamCompRow = {
  map: string;
  team: string;
  plays: number | string;
  wins: number | string;
  winRate: number | string;
  score: number | string;
};

type TeamMapRow = {
  map: string;
};

export type MapMetaRawRow = {
  mode: string;
  map: string;
  brawlerId: number | null;
  brawlerName: string;
  plays: number | string;
  wins: number | string;
  draws: number | string;
};

export class MetaSnapshotUnavailableError extends Error {
  constructor() {
    super("Meta snapshot refresh is overdue");
    this.name = "MetaSnapshotUnavailableError";
  }
}

export function assertMetaSnapshotFresh(refreshedAt: string) {
  const timestamp = Date.parse(refreshedAt);
  if (!Number.isFinite(timestamp) || timestamp < Date.now() - META_SNAPSHOT_MAX_AGE_MS) {
    throw new MetaSnapshotUnavailableError();
  }
}

export function buildMapMetaStatsQuery(minimumPlays = MINIMUM_META_PLAYS) {
  return sql`
    -- Pre-aggregate each source before UNION ALL to avoid grouping ~100k raw rows
    -- together. Sum source counts to preserve the original combined sample.
    WITH source_totals AS (
      SELECT
        mode, map, brawler_name,
        max(brawler_id) AS brawler_id,
        count(*) AS plays,
        count(*) FILTER (WHERE result = 'victory') AS wins,
        count(*) FILTER (WHERE result = 'draw') AS draws
      FROM battle_team_participants
      WHERE battle_timestamp >= now() - (${META_WINDOW_DAYS} * interval '1 day')
        AND result IS NOT NULL
        AND brawler_name IS NOT NULL
        AND brawler_name <> 'Unknown'
      GROUP BY mode, map, brawler_name

      UNION ALL

      SELECT
        mode, map, brawler_name,
        max(brawler_id) AS brawler_id,
        count(*) AS plays,
        count(*) FILTER (WHERE result = 'victory') AS wins,
        count(*) FILTER (WHERE result = 'draw') AS draws
      FROM battle_logs
      WHERE meta_perspective_only = true
        AND battle_timestamp >= now() - (${META_WINDOW_DAYS} * interval '1 day')
        AND result IS NOT NULL
        AND brawler_name IS NOT NULL
        AND brawler_name <> 'Unknown'
      GROUP BY mode, map, brawler_name
    )
    SELECT
      mode,
      map,
      max(brawler_id) AS "brawlerId",
      brawler_name AS "brawlerName",
      sum(plays) AS plays,
      sum(wins) AS wins,
      sum(draws) AS draws
    FROM source_totals
    GROUP BY mode, map, brawler_name
    HAVING sum(plays) >= ${minimumPlays}
  `;
}

export async function queryMapMetaStats(minimumPlays = MINIMUM_META_PLAYS) {
  // Pre-aggregated 30-day snapshot refreshed by pg_cron. This avoids a full
  // participant+perspective scan on every cold function invocation.
  const result = await db.execute<MapMetaRawRow & { refreshedAt: string; recentPlays: number | string; lastBattleAt: string }>(sql`
    SELECT mode, map, brawler_id AS "brawlerId", brawler_name AS "brawlerName",
           plays, wins, draws, recent_plays AS "recentPlays",
           last_battle_at::text AS "lastBattleAt", refreshed_at::text AS "refreshedAt"
    FROM analytics_private.meta_brawler_quality_snapshot
    WHERE plays >= ${minimumPlays}
  `);
  // Inspect freshness instead of filtering overdue rows into a successful empty
  // result. A genuinely empty sample remains empty; stale statistics are errors.
  for (const row of result.rows) assertMetaSnapshotFresh(row.refreshedAt);
  return result;
}

export function buildCounterStatsQuery(brawler: string, layout: BattleStorageLayout = "legacy") {
  const battleKey = sql.raw(layout === "compact-v1" ? "battle_id" : "battle_fingerprint");
  // The day key can share index entries across a whole UTC day. Retain the
  // exact rolling cutoff, including the partial first day and DST transitions.
  const cutoff = sql`now() - (${META_WINDOW_DAYS} * interval '1 day')`;
  const dayFilter = layout === "compact-v1" ? sql`
        AND (battle_timestamp AT TIME ZONE 'UTC')::date >= ((${cutoff}) AT TIME ZONE 'UTC')::date` : sql.empty();
  return sql`
    WITH target_teams AS (
      SELECT DISTINCT ${battleKey}, team_index
      FROM battle_team_participants
      WHERE battle_timestamp >= ${cutoff}
        AND brawler_name = ${brawler}${dayFilter}
    ),
    opponent_rows AS (
      SELECT
        participants.brawler_name AS brawler,
        participants.result AS opponent_result
      FROM battle_team_participants AS participants
      JOIN target_teams ON
        target_teams.${battleKey} = participants.${battleKey}
        AND target_teams.team_index <> participants.team_index
      WHERE participants.battle_timestamp >= now() - (${META_WINDOW_DAYS} * interval '1 day')
        AND participants.brawler_name IS NOT NULL
        AND participants.brawler_name <> ${brawler}
    )
    SELECT
      brawler,
      count(*) AS plays,
      sum(CASE WHEN opponent_result = 'victory' THEN 1 ELSE 0 END) AS wins,
      floor((sum(CASE WHEN opponent_result = 'victory' THEN 1 ELSE 0 END)::numeric / count(*)) * 100) AS "winRate",
      floor(((sum(CASE WHEN opponent_result = 'victory' THEN 1 ELSE 0 END)::numeric / count(*)) * 100) * count(*) / (count(*) + 3)) AS score
    FROM opponent_rows
    GROUP BY brawler
    HAVING count(*) >= ${MINIMUM_TEAM_PLAYS}
    ORDER BY score DESC, plays DESC, brawler ASC
    LIMIT 50
  `;
}

export async function queryCounterStats(brawler: string) {
  const layout = getBattleStorageLayout();
  if (layout === "auto") return withDetectedBattleStorage(false, (tx, detected) => tx.execute<CounterRow>(buildCounterStatsQuery(brawler, detected)));
  return db.execute<CounterRow>(buildCounterStatsQuery(brawler, layout));
}

export function buildTeamCompStatsQuery(mapName: string, layout: BattleStorageLayout = "legacy") {
  const battleKey = sql.raw(layout === "compact-v1" ? "battle_id" : "battle_fingerprint");
  const splitByMap = layout === "compact-v1" && mapName === "";
  const mapFilter = splitByMap ? sql`AND map = active.map` : mapName ? sql`AND map = ${mapName}` : sql.empty();
  const teams = sql`
      SELECT
        ${battleKey},
        map,
        team_index,
        result,
        string_agg(brawler_name, ' + ' ORDER BY brawler_name) AS team
      FROM battle_team_participants
      WHERE battle_timestamp >= now() - (${META_WINDOW_DAYS} * interval '1 day')
        ${mapFilter}
        AND brawler_name IS NOT NULL
      GROUP BY ${battleKey}, map, team_index, result
      HAVING count(*) >= 2
  `;
  // Sort one map at a time using the map/time index. Apply the score and
  // top-80 limit globally. Empty map names still count in the all-map view.
  return sql`
    WITH battle_teams AS (
      ${splitByMap ? sql`SELECT grouped.*
        FROM (${recentTeamMaps(true)}) active
        CROSS JOIN LATERAL (${teams}) grouped` : teams}
    )
    SELECT
      map,
      team,
      count(*) AS plays,
      sum(CASE WHEN result = 'victory' THEN 1 ELSE 0 END) AS wins,
      floor((sum(CASE WHEN result = 'victory' THEN 1 ELSE 0 END)::numeric / count(*)) * 100) AS "winRate",
      floor(((sum(CASE WHEN result = 'victory' THEN 1 ELSE 0 END)::numeric / count(*)) * 100) * count(*) / (count(*) + 3)) AS score
    FROM battle_teams
    GROUP BY map, team
    HAVING count(*) >= ${MINIMUM_TEAM_PLAYS}
    ORDER BY score DESC, plays DESC, map ASC, team ASC
    LIMIT 80
  `;
}

export async function queryTeamCompStats(mapName: string) {
  const layout = getBattleStorageLayout();
  if (layout === "auto") return withDetectedBattleStorage(false, (tx, detected) => tx.execute<TeamCompRow>(buildTeamCompStatsQuery(mapName, detected)));
  return db.execute<TeamCompRow>(buildTeamCompStatsQuery(mapName, layout));
}

function recentTeamMaps(includeEmpty: boolean) {
  const eligible = includeEmpty ? sql`map IS NOT NULL` : sql`map <> ''`;
  // Walk the leading keys of (map, battle_timestamp) once per distinct map.
  // Probe each key for one recent battle, including maps that are rarely played.
  return sql`
    WITH RECURSIVE maps AS (
      (SELECT map FROM battle_team_participants
       WHERE ${eligible} ORDER BY map LIMIT 1)
      UNION ALL
      SELECT next_map.map FROM maps
      CROSS JOIN LATERAL (
        SELECT map FROM battle_team_participants
        WHERE map > maps.map AND ${eligible}
        ORDER BY map LIMIT 1
      ) next_map
    )
    SELECT maps.map FROM maps
    WHERE EXISTS (
      SELECT 1 FROM battle_team_participants p
      WHERE p.map = maps.map
        AND p.battle_timestamp >= now() - (${META_WINDOW_DAYS} * interval '1 day')
    )
    ORDER BY maps.map
  `;
}

export function buildTeamMapsQuery() {
  return recentTeamMaps(false);
}

export async function queryTeamMaps() {
  return db.execute<TeamMapRow>(buildTeamMapsQuery());
}
