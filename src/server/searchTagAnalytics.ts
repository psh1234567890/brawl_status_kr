import "server-only";

import { getContext } from "@netlify/functions";
import { db } from "../db";
import { isAutomatedAgent } from "../utils/automatedAgent";
import { recordUsageEvent, skipUsage } from "./usageAnalytics";
import { isValidPlayerTag, normalizePlayerTag } from "../utils/playerTag";

// A bounded aggregate row per hour and public player tag. Do not add IPs,
// authenticated account IDs, cookies, or per-request rows to this table.
export function searchVisitorCountry(request?: Request): string {
  let code: string | null | undefined;
  if (process.env.BRAWLOOP_NETLIFY_PRODUCTION === "1") {
    try {
      code = getContext().geo?.country?.code;
    } catch {
      // There is no Netlify request context when running outside the platform.
      return "ZZ";
    }
  } else if (process.env.VERCEL === "1") {
    code = request?.headers.get("x-vercel-ip-country");
  }
  const country = code?.trim().toUpperCase() ?? "";
  return /^[A-Z]{2}$/.test(country) ? country : "ZZ";
}

export async function recordSuccessfulSearch(tag: string, request?: Request): Promise<void> {
  if (skipUsage(request) || !isValidPlayerTag(tag)) return;
  if (isAutomatedAgent(request?.headers.get("user-agent"))) {
    return recordUsageEvent("automated_usage_request", request);
  }

  try {
    const countryCode = searchVisitorCountry(request);
    await db.$client.query(
      `WITH counted AS (
        INSERT INTO analytics_private.search_tag_hourly
        (hour_bucket, player_tag, search_count, last_searched_at)
       VALUES (date_trunc('hour', now()), $1, 1, now())
       ON CONFLICT (hour_bucket, player_tag) DO UPDATE SET
         search_count = analytics_private.search_tag_hourly.search_count + 1,
         last_searched_at = GREATEST(
           analytics_private.search_tag_hourly.last_searched_at, EXCLUDED.last_searched_at
         )
         RETURNING hour_bucket, player_tag
       ), success AS (
         INSERT INTO analytics_private.usage_hourly (hour_bucket, event_kind, event_count)
         SELECT hour_bucket, 'player_search_success', 1 FROM counted
         ON CONFLICT (hour_bucket, event_kind) DO UPDATE SET
           event_count = analytics_private.usage_hourly.event_count + 1
       )
       INSERT INTO analytics_private.search_tag_country_hourly
         (hour_bucket, player_tag, country_code, search_count)
       SELECT hour_bucket, player_tag, $2, 1 FROM counted
       ON CONFLICT (hour_bucket, player_tag, country_code) DO UPDATE SET
         search_count = analytics_private.search_tag_country_hourly.search_count + 1`,
      [normalizePlayerTag(tag), countryCode],
    );
  } catch {
    // This optional statistic must never break player searches or log tags.
    console.warn(JSON.stringify({ event: "search_tag_analytics_unavailable" }));
  }
}

export type SearchTagSummary = {
  playerTag: string;
  searchCount: string;
  lastSearchedAt: string;
  countries: Array<{ countryCode: string; searchCount: string }>;
};

export type SearchCountrySummary = {
  countryCode: string;
  searchCount: string;
};
