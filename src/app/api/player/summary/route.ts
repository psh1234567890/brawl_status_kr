import { measureSearchStage } from "../../../../server/searchTiming";
import { inArray, sql } from "drizzle-orm";
import { db } from "../../../../db";
import { battleLogs } from "../../../../db/schema";
import { rejectRateLimitedRequest } from "../../../../server/rateLimit";
import { rejectSharedPublicRateLimit } from "../../../../server/sharedPublicRateLimit";
import type { PlayerSearchSummary } from "../../../../types/brawl";
import { isValidPlayerTag, normalizePlayerTag } from "../../../../utils/playerTag";

export async function GET(request: Request) {
  // Share the expensive history budget with callers of the legacy endpoint.
  const limited = rejectRateLimitedRequest(request, "player-history", { limit: 60, windowMs: 60_000 });
  if (limited) return limited;
  const tag = new URL(request.url).searchParams.get("tag");
  if (!tag || !isValidPlayerTag(tag)) {
    return Response.json({ error: "올바른 플레이어 태그가 필요합니다." }, { status: 400 });
  }
  const sharedLimited = await measureSearchStage("summary.limit", () => rejectSharedPublicRateLimit(request, "public-player-history", 60));
  if (sharedLimited) return sharedLimited;

  try {
    const normalized = normalizePlayerTag(tag);
    const tags = [...new Set([tag, normalized, `#${normalized}`])];
    const result = await measureSearchStage("summary.query", () => db.execute<{ summary: PlayerSearchSummary }>(sql`
      WITH player_battles AS MATERIALIZED (
        SELECT brawler_name, mode, map, result, trophy_change,
               (battle_timestamp AT TIME ZONE 'Asia/Seoul')::date AS day
        FROM ${battleLogs}
        WHERE ${inArray(battleLogs.playerTag, tags)}
          AND coalesce(battle_detail_json->'battle'->>'type', '') <> 'friendly'
      ), totals AS (
        SELECT count(*) AS "totalTrackedGames", count(DISTINCT day) AS "trackedDays",
               coalesce(sum(trophy_change), 0) AS "totalTrophyDelta"
        FROM player_battles WHERE day IS NOT NULL
      ), brawlers AS (
        SELECT brawler_name AS name, count(*) AS plays, count(*) FILTER (WHERE result = 'victory') AS wins
        FROM player_battles GROUP BY brawler_name
      ), daily AS (
        SELECT day, count(*) AS plays, count(*) FILTER (WHERE result = 'victory') AS wins,
               count(*) FILTER (WHERE result = 'defeat') AS defeats,
               count(*) FILTER (WHERE result = 'draw') AS draws,
               coalesce(sum(trophy_change), 0) AS "trophyDelta"
        FROM player_battles WHERE day >= (now() AT TIME ZONE 'Asia/Seoul')::date - 89
        GROUP BY day ORDER BY day DESC LIMIT 90
      ), buckets AS (
        SELECT grouping(mode) AS map_bucket, coalesce(mode, map) AS name, count(*) AS plays,
               count(*) FILTER (WHERE result = 'victory') AS wins,
               coalesce(sum(trophy_change), 0) AS "trophyDelta"
        FROM player_battles WHERE day IS NOT NULL GROUP BY GROUPING SETS ((mode), (map))
      ), modes AS (
        SELECT name, plays, wins, wins * 100 / plays AS "winRate", "trophyDelta"
        FROM buckets WHERE map_bucket = 0 ORDER BY plays DESC, name LIMIT 8
      ), maps AS (
        SELECT name, plays, wins, wins * 100 / plays AS "winRate", "trophyDelta"
        FROM buckets WHERE map_bucket = 1 ORDER BY plays DESC, name LIMIT 8
      )
      SELECT jsonb_build_object(
        'stats', jsonb_build_object(
          'totalGames', (SELECT coalesce(sum(plays), 0) FROM brawlers),
          'brawlers', (SELECT coalesce(jsonb_agg(b ORDER BY "winRate" DESC, name), '[]') FROM (
            SELECT name, plays, wins, wins * 100 / plays AS "winRate" FROM brawlers
          ) b)
        ),
        'history', to_jsonb(totals) || jsonb_build_object(
          'daily', (SELECT coalesce(jsonb_agg(daily ORDER BY day DESC), '[]') FROM daily),
          'topModes', (SELECT coalesce(jsonb_agg(modes ORDER BY plays DESC, name), '[]') FROM modes),
          'topMaps', (SELECT coalesce(jsonb_agg(maps ORDER BY plays DESC, name), '[]') FROM maps)
        )
      ) AS summary FROM totals
    `));
    return Response.json(result.rows[0].summary, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error(JSON.stringify({ event: "player_summary_failed", errorName: error instanceof Error ? error.name : "UnknownError" }));
    return Response.json({ error: "전적 통계를 계산하지 못했습니다." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
