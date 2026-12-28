import { NextResponse } from "next/server";
import { getAuthenticatedAccount } from "../../../../server/account";
import { hasUsageAdminAccess, readUsageLifetime, summarizeLifetime, summarizeUsage, summarizeEngagement, summarizeProductFunnel } from "../../../../server/usageAnalytics";
import { readSearchSnapshot, summarizeSearch } from "../../../../server/searchReport";
import { readApiPerformanceHours } from "../../../../server/apiPerformance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
  try {
    const account = await getAuthenticatedAccount(request);
    if (!(await hasUsageAdminAccess(account.userId))) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers });
    }
    const now = new Date();
    const [snapshot, lifetimeRows, apiPerformance24h, apiPerformance7d] = await Promise.all([
      readSearchSnapshot(now), readUsageLifetime(), readApiPerformanceHours(24), readApiPerformanceHours(168),
    ]);
    const { hours, recentSearchTags, searchCountries7Days } = snapshot;
    const usage = summarizeUsage(hours, now);
    return NextResponse.json({
      ...usage,
      ...summarizeLifetime(lifetimeRows),
      engagement: summarizeEngagement(hours, lifetimeRows, now),
      productFunnel: summarizeProductFunnel(hours, lifetimeRows, now),
      searchReport: summarizeSearch(snapshot, usage),
      recentSearchTags,
      searchCountries7Days,
      apiPerformance24h,
      apiPerformance7d,
    }, { headers });
  } catch {
    // Do not disclose whether a specific user exists or is allowlisted.
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers });
  }
}
