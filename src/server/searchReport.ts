import "server-only";
import { db } from "../db";
import type { RankedSearchTag, SearchPeriod, SearchReport } from "../types/adminSearch";
import type { SearchCountrySummary, SearchTagSummary } from "./searchTagAnalytics";
import type { UsageHourRow } from "./usageAnalytics";

const recentLimit = 200;
const rankingLimit = 20;
const highFrequencyPerHour = 30;

type Observations = {
  searches: number;
  distinct: number;
  frequent: number;
  mismatch: boolean;
  top: RankedSearchTag[];
};
type Snapshot = {
  hours: UsageHourRow[];
  recentSearchTags: SearchTagSummary[];
  searchCountries7Days: SearchCountrySummary[];
  today: Observations;
  last7Days: Observations;
};

// One statement gives the dashboard a single MVCC snapshot, including during concurrent searches.
// Restrict data to the seven KST calendar days used by every consumer of the hourly series.
export async function readSearchSnapshot(now: Date): Promise<Snapshot> {
  const { rows } = await db.$client.query<Snapshot>(`
    WITH bounds AS (
      SELECT date_trunc('day', $1::timestamptz, 'Asia/Seoul') AS midnight,
             date_trunc('day', $1::timestamptz, 'Asia/Seoul') - interval '144 hours' AS start_at,
             $1::timestamptz AS sampled
    ), hours AS (
      SELECT hour_bucket, event_kind, event_count
      FROM analytics_private.usage_hourly, bounds
      WHERE hour_bucket BETWEEN start_at AND sampled
    ), tags AS (
      SELECT hour_bucket, player_tag, search_count, last_searched_at
      FROM analytics_private.search_tag_hourly, bounds
      WHERE hour_bucket BETWEEN start_at AND sampled AND search_count > 0
    ), gaps AS (
      SELECT hour_bucket
      FROM (SELECT hour_bucket, SUM(search_count) AS total FROM tags GROUP BY hour_bucket) t
      FULL JOIN (SELECT hour_bucket, event_count FROM hours WHERE event_kind = 'player_search_success') u
        USING (hour_bucket)
      WHERE COALESCE(t.total, 0) <> COALESCE(u.event_count, 0)
    ), periods AS (
      SELECT 'today' AS period, midnight AS since FROM bounds
      UNION ALL SELECT 'last7Days', start_at FROM bounds
    ), grouped AS (
      SELECT period, player_tag, SUM(search_count) AS total, MAX(search_count) AS peak,
             MAX(last_searched_at) AS last_search
      FROM tags JOIN periods ON hour_bucket >= since
      GROUP BY period, player_tag
    ), summaries AS (
      SELECT p.period, json_build_object(
        'searches', COALESCE(SUM(g.total), 0),
        'distinct', COUNT(g.player_tag),
        'frequent', COUNT(*) FILTER (WHERE g.peak >= $2),
        'mismatch', EXISTS (SELECT 1 FROM gaps WHERE hour_bucket >= p.since),
        'top', ARRAY(
          SELECT json_build_object('playerTag', player_tag, 'searchCount', total, 'peakHourlyCount', peak)
          FROM grouped WHERE period = p.period
          ORDER BY total DESC, player_tag LIMIT $3
        )
      ) AS summary
      FROM periods p LEFT JOIN grouped g USING (period)
      GROUP BY p.period, p.since
    ), recent AS (
      SELECT player_tag, total, last_search FROM grouped WHERE period = 'last7Days'
      ORDER BY last_search DESC, player_tag LIMIT $4
    ), countries AS (
      SELECT player_tag, country_code, SUM(search_count) AS total
      FROM analytics_private.search_tag_country_hourly, bounds
      WHERE hour_bucket BETWEEN start_at AND sampled
      GROUP BY player_tag, country_code
    ), breakdown AS (
      SELECT player_tag, json_agg(json_build_object(
        'countryCode', country_code, 'searchCount', c.total::text
      ) ORDER BY c.total DESC, country_code) AS countries
      FROM countries c JOIN recent USING (player_tag) GROUP BY player_tag
    )
    SELECT (SELECT summary FROM summaries WHERE period = 'today') AS today,
      (SELECT summary FROM summaries WHERE period = 'last7Days') AS "last7Days",
      ARRAY(SELECT json_build_object(
        'hour', to_char(hour_bucket AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD HH24:00'),
        'kind', event_kind, 'count', event_count::text
      ) FROM hours ORDER BY hour_bucket DESC, event_kind) AS hours,
      ARRAY(SELECT json_build_object(
        'playerTag', player_tag, 'searchCount', r.total::text, 'lastSearchedAt', r.last_search,
        'countries', COALESCE(b.countries, '[]'::json)
      ) FROM recent r LEFT JOIN breakdown b USING (player_tag)
      ORDER BY r.last_search DESC, player_tag) AS "recentSearchTags",
      ARRAY(SELECT json_build_object('countryCode', country_code, 'searchCount', SUM(total)::text)
        FROM countries GROUP BY country_code ORDER BY SUM(total) DESC, country_code
      ) AS "searchCountries7Days"
  `, [now.toISOString(), highFrequencyPerHour, rankingLimit, recentLimit]);
  return rows[0];
}

type Counts = { searches: number; successfulSearches: number };
export function summarizeSearch(snapshot: Snapshot, usage: {
  today: Counts; last7Days: Counts; daily: { day: string }[];
}): SearchReport {
  const endDay = usage.daily[6].day;
  function period(key: "today" | "last7Days", startDay: string): SearchPeriod {
    const observed = snapshot[key];
    const { searches, successfulSearches } = usage[key];
    const hasCounters = snapshot.hours.some(row => row.hour.slice(0, 10) >= startDay);
    const matched = !observed.mismatch && observed.searches === successfulSearches &&
      observed.distinct <= successfulSearches && Number.isSafeInteger(searches) &&
      Number.isSafeInteger(successfulSearches) && searches >= successfulSearches;
    const status = !hasCounters && !observed.searches ? "unavailable" : matched ? "matched" : "mismatch";
    const usable = status === "matched";
    return {
      startDay, endDay, status,
      requests: hasCounters ? searches : null,
      successes: hasCounters ? successfulSearches : null,
      failures: hasCounters ? searches - successfulSearches : null,
      observedTagSearches: observed.searches,
      distinctTags: usable ? observed.distinct : null,
      repeatSuccesses: usable ? successfulSearches - observed.distinct : null,
      highFrequencyTags: usable ? observed.frequent : null,
      topTags: usable ? observed.top : null,
    };
  }
  return {
    timeZone: "Asia/Seoul", recentLimit, rankingLimit, highFrequencyPerHour,
    today: period("today", endDay), last7Days: period("last7Days", usage.daily[0].day),
  };
}
