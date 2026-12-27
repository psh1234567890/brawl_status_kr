import "server-only";
import { db } from "../db";
import type { CommunityProgress, GrowthGroup, GrowthPeriod, GrowthReport, GrowthStats } from "../utils/communityGrowth";
import { hasUsageAdminAccess } from "./usageAnalytics";

const minimum = 5;
const timeZone = "Asia/Seoul";
export function growthDates(period: GrowthPeriod, now: Date) {
  // Use UTC calendar operations on the Korean civil date, independent of server TZ.
  const end = new Date(now.getTime() + 9 * 3600000);
  end.setUTCHours(0, 0, 0, 0);
  if (period === "month") end.setUTCDate(1);
  if (period === "week") end.setUTCDate(end.getUTCDate() - (end.getUTCDay() + 6) % 7);
  const count = { day: 14, week: 8, month: 6 }[period];
  return Array.from({ length: count + 1 }, (_, i) => {
    const d = new Date(end);
    if (period === "month") d.setUTCMonth(d.getUTCMonth() + i - count);
    else d.setUTCDate(d.getUTCDate() + (i - count) * (period === "week" ? 7 : 1));
    return d.toISOString().slice(0, 10);
  });
}

type Totals = { games: number; wins: number; defeats: number; draws: number; trophies: number; missing: number };
type Row = Totals & { kind: "bucket" | "brawler" | "mode"; name: string };
const empty: Totals = { games: 0, wins: 0, defeats: 0, draws: 0, trophies: 0, missing: 0 };
const known = (t: Pick<Totals, "wins" | "defeats" | "draws">) => t.wins + t.defeats + t.draws;
function stats(t: Totals): GrowthStats {
  return { games: t.games, wins: t.wins, defeats: t.defeats, draws: t.draws,
    unknown: t.games - known(t), winRate: known(t) >= minimum ? 100 * t.wins / known(t) : null,
    trophyChange: !t.games || t.missing ? null : t.trophies, missingTrophies: t.missing };
}

function rank(rows: Row[], kind: Row["kind"]) {
  const groups: GrowthGroup[] = rows.filter(r => r.kind === kind && r.name && r.name.toLowerCase() !== "unknown")
    .map(r => ({ ...stats(r), name: r.name, rank: null }));
  const compare = (a: GrowthGroup, b: GrowthGroup) => b.wins * known(a) - a.wins * known(b);
  groups.sort((a, b) => Number(a.winRate === null) - Number(b.winRate === null)
    || (a.winRate === null ? 0 : compare(a, b)) || b.games - a.games || a.name.localeCompare(b.name));
  groups.forEach((g, i) => {
    if (g.winRate !== null) g.rank = i && compare(g, groups[i - 1]) === 0 ? groups[i - 1].rank : i + 1;
  });
  return groups;
}

export function growthBattles(dates: string[], rows: Row[]): NonNullable<GrowthReport["battles"]> {
  const byDate = new Map(rows.filter(r => r.kind === "bucket").map(r => [r.name, r]));
  const totals = dates.slice(0, -1).map(d => byDate.get(d) ?? empty);
  function section(from: number, to: number) {
    const sum = { ...empty };
    for (let i = from; i < to; i++) {
      for (const k of Object.keys(empty) as (keyof Totals)[]) sum[k] += totals[i][k];
    }
    return { start: dates[from], end: dates[to], ...stats(sum) };
  }
  const previous = section(0, totals.length / 2);
  const recent = section(totals.length / 2, totals.length);
  return { previous, recent, buckets: totals.map((_, i) => section(i, i + 1)),
    deltaPoints: recent.winRate === null || previous.winRate === null ? null : recent.winRate - previous.winRate,
    brawlers: rank(rows, "brawler"), modes: rank(rows, "mode") };
}

async function readBattles(tag: string, period: GrowthPeriod, now: Date) {
  const dates = growthDates(period, now);
  const bare = tag.replace(/^#/, "");
  const { rows } = await db.$client.query<Row>(`
    WITH matches AS (
      SELECT DISTINCT ON (battle_time) battle_timestamp AT TIME ZONE 'Asia/Seoul' AS local_time,
        brawler_name, mode, result, trophy_change
      FROM public.battle_logs
      WHERE player_tag IN ($1,$2) AND battle_timestamp >= ($3::date::timestamp AT TIME ZONE 'Asia/Seoul')
        AND battle_timestamp < ($4::date::timestamp AT TIME ZONE 'Asia/Seoul')
        AND lower(mode) IS DISTINCT FROM 'friendly'
        AND lower(battle_detail_json->'battle'->>'type') IS DISTINCT FROM 'friendly'
      ORDER BY battle_time, (player_tag = $1) DESC
    ), dimensions AS (
      SELECT to_char(date_trunc($5::text, local_time),'YYYY-MM-DD') AS bucket,
        CASE WHEN local_time >= $6::date THEN brawler_name END AS brawler,
        CASE WHEN local_time >= $6::date THEN mode END AS game_mode, result, trophy_change
      FROM matches
    )
    SELECT CASE WHEN grouping(bucket)=0 THEN 'bucket' WHEN grouping(brawler)=0 THEN 'brawler' ELSE 'mode' END AS kind,
      coalesce(bucket,brawler,game_mode) AS name, count(*)::int AS games,
      count(*) FILTER (WHERE result='victory')::int AS wins,
      count(*) FILTER (WHERE result='defeat')::int AS defeats,
      count(*) FILTER (WHERE result='draw')::int AS draws,
      coalesce(sum(trophy_change),0)::int AS trophies, count(*) FILTER (WHERE trophy_change IS NULL)::int AS missing
    FROM dimensions GROUP BY GROUPING SETS ((bucket),(brawler),(game_mode))
    HAVING coalesce(bucket,brawler,game_mode) IS NOT NULL`,
    ["#" + bare, bare, dates[0], dates.at(-1), period, dates[(dates.length - 1) / 2]]);
  return growthBattles(dates, rows);
}

export async function growthReport(userId: string, period: GrowthPeriod, now = new Date()): Promise<GrowthReport> {
  const { rows: [activity] } = await db.$client.query<{ tag: string | null; days: number; guide: boolean }>(`
    WITH approved AS (
      SELECT created_at, category='guide' AS guide FROM public.community_posts
      WHERE author_id=$1 AND status='published' AND reviewed_at IS NOT NULL AND report_flags=0
      UNION ALL
      SELECT c.created_at, false FROM public.community_comments c JOIN public.community_posts p ON p.id=c.post_id
      WHERE c.author_id=$1 AND c.status='published' AND c.reviewed_at IS NOT NULL AND c.report_flags=0
        AND p.status='published' AND p.report_flags=0 AND p.author_id IS DISTINCT FROM c.author_id
    ) SELECT (SELECT default_player_tag FROM public.auth_users WHERE id=$1) AS tag,
      count(DISTINCT (created_at AT TIME ZONE 'Asia/Seoul')::date)::int AS days,
      coalesce(bool_or(guide),false) AS guide FROM approved`, [userId]);
  const [admin, battles] = await Promise.all([
    hasUsageAdminAccess(userId).catch(() => false),
    activity.tag ? readBattles(activity.tag, period, now) : null,
  ]);
  const points = activity.days * 10;
  const level = Math.floor(points / 50) + 1;
  const progress: CommunityProgress = { activeDays: activity.days, points, level, nextLevel: level * 50,
    title: level >= 5 ? "mentor" : level >= 2 ? "regular" : "rookie", achievements: [], badges: [] };
  if (activity.days) progress.achievements.push("first");
  if (activity.days >= 7) progress.achievements.push("sevenDays");
  if (activity.guide) { progress.achievements.push("guide"); progress.badges.push("guide"); }
  if (admin) progress.badges.push("admin");
  return { period, minimum, timeZone, progress, battles };
}
