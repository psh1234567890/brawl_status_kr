import type { AdminRecentSearchTag } from "../../src/components/admin/AdminSearchPanel";
import type { SearchPeriod, SearchReport } from "../../src/types/adminSearch";
import type { SearchCounts } from "../../src/utils/adminUsageMetrics";

export type SearchFixture = {
  searchReport?: SearchReport;
  recentSearchTags: AdminRecentSearchTag[];
  today: SearchCounts;
  last7Days: SearchCounts;
  allTime: SearchCounts;
  trackingStartedAt: string | null;
  automationFirstSeen: string | null;
  automatedToday: number;
  automatedLast7Days: number;
  automatedAllTime: number;
  failureReasonsToday?: Record<string, number>;
  failureReasonsLast7Days?: Record<string, number>;
  failureReasonsAllTime?: Record<string, number>;
};

export type SearchCase = "example" | "truncated" | "empty" | "zero" | "offset" | "missing";
const stamp = "2026-12-29T12:05:00+09:00";

function observed(successes: number, failures: number, tags: number, top: SearchPeriod["topTags"]): SearchPeriod {
  return {
    startDay: "2026-12-29", endDay: "2026-12-29", status: "matched", requests: successes + failures, successes, failures,
    observedTagSearches: successes, distinctTags: tags, repeatSuccesses: successes - tags,
    highFrequencyTags: top?.filter(item => item.peakHourlyCount >= 30).length ?? 0, topTags: top,
  };
}

function mismatch(successes: number, observedTagSearches: number): SearchPeriod {
  return { ...observed(successes, 0, 0, null), status: "mismatch", distinctTags: null, repeatSuccesses: null,
    highFrequencyTags: null, observedTagSearches };
}

function exampleRow(searchCount: number, peakHourlyCount: number) {
  return { playerTag: "FIX1", searchCount, peakHourlyCount };
}

function recentRow(playerTag: string, searchCount: string, countryCode = "ZZ"): AdminRecentSearchTag {
  return { playerTag, searchCount, lastSearchedAt: stamp, countries: [{ countryCode, searchCount }] };
}

function fixture(today: SearchPeriod, week: SearchPeriod, recentSearchTags: AdminRecentSearchTag[]): SearchFixture {
  const counts = (row: SearchPeriod) => ({ searches: row.requests ?? 0, successfulSearches: row.successes ?? 0 });
  return {
    searchReport: { timeZone: "Asia/Seoul", recentLimit: 200, rankingLimit: 20, highFrequencyPerHour: 30,
      today, last7Days: { ...week, startDay: "2026-12-23" } },
    recentSearchTags, today: counts(today), last7Days: counts(week), allTime: counts(week),
    trackingStartedAt: "2026-12-22 09:00:00-05", automationFirstSeen: null, automatedToday: 0, automatedLast7Days: 0, automatedAllTime: 0,
  };
}

const zero = observed(0, 0, 0, []);
const empty: SearchPeriod = { ...mismatch(0, 0), status: "unavailable", requests: null, successes: null, failures: null };
const example = fixture(
  observed(108, 3, 15, [exampleRow(89, 88)]),
  observed(114, 3, 16, [exampleRow(91, 88)]),
  [recentRow("FIX1", "91")],
);
const peak = observed(234, 0, 205, [exampleRow(30, 30),
  ...Array.from({ length: 19 }, (_, index) => ({ playerTag: "FIX" + (index + 2), searchCount: 1, peakHourlyCount: 1 }))]);

export const examples: Record<SearchCase, SearchFixture> = {
  example: { ...example, allTime: { searches: 1117, successfulSearches: 1114 }, automationFirstSeen: stamp,
    automatedToday: 12, automatedLast7Days: 12, automatedAllTime: 12, failureReasonsToday: { player_search_error_404: 3 } },
  truncated: fixture(peak, peak, Array.from({ length: 200 }, (_, index) => recentRow("FIX" + (205 - index), "1", "KR"))),
  empty: fixture(empty, empty, []),
  zero: fixture(zero, zero, []),
  offset: fixture(zero, mismatch(3, 3), [recentRow("FIX1", "3")]),
  missing: fixture(mismatch(2, 0), mismatch(5, 3), [recentRow("FIX1", "3")]),
};

export function adminUsageResponse(data: SearchFixture) {
  const otherCounts = { visits: 0, gameEnds: 0 };
  return {
    daily: [], recentHours: [], byGame: {}, byGameToday: {}, byGameAllTime: {},
    sampledAt: "2026-12-29T03:30:00Z",
    ...data,
    today: { ...otherCounts, ...data.today },
    last7Days: { ...otherCounts, ...data.last7Days },
    allTime: { ...otherCounts, ...data.allTime },
  };
}
