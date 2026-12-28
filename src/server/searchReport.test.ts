import { describe, expect, it, vi } from "vitest";
import { readSearchSnapshot, summarizeSearch } from "./searchReport";
import { summarizeUsage, type UsageHourRow } from "./usageAnalytics";

vi.mock("server-only", () => ({}));
const query = vi.hoisted(() => vi.fn());
vi.mock("../db", () => ({ db: { $client: { query } } }));

const now = new Date("2026-12-28T15:00:00Z");
const hour = "2026-12-29 00:00";
const tags = {
  searches: 108, distinct: 15, mismatch: false, frequent: 1,
  top: [{ playerTag: "FIX1", searchCount: 89, peakHourlyCount: 45 }],
};
function summary(hours: UsageHourRow[], today = tags) {
  return summarizeSearch({ hours, today, last7Days: tags, recentSearchTags: [], searchCountries7Days: [] },
    summarizeUsage(hours, now));
}

describe("search report contract", () => {
  it("reads only private counters in a single bounded statement", async () => {
    query.mockResolvedValueOnce({ rows: [{}] });
    await readSearchSnapshot(now);
    expect(query).toHaveBeenCalledOnce();
    const [sql, params] = query.mock.calls[0];
    expect(params).toEqual([now.toISOString(), 30, 20, 200]);
    expect(sql).toContain("Asia/Seoul");
    expect(sql).toContain("ORDER BY total DESC, player_tag LIMIT $3");
    expect(sql).toContain("ORDER BY last_search DESC, player_tag LIMIT $4");
    expect(sql).not.toMatch(/auth_users|ip_address|user_agent|user_id|account_id|cookie|request_id|email/i);
  });

  it("counts requests once, including errors but excluding status details and automated traffic", () => {
    const result = summary([
      { hour, kind: "player_search_success", count: "108" },
      { hour, kind: "player_search_error", count: "3" },
      { hour, kind: "player_search_error_429", count: "3" },
      { hour, kind: "automated_usage_request", count: "11" },
      { hour: "2026-12-22 23:00", kind: "player_search_success", count: "7" },
    ]);
    expect(result.today).toMatchObject({
      status: "matched", startDay: "2026-12-29", requests: 111, successes: 108, failures: 3,
      distinctTags: 15, repeatSuccesses: 93, topTags: [{ searchCount: 89 }],
    });
    expect(result.last7Days).toMatchObject({ startDay: "2026-12-23", requests: 111 });
  });

  it("does not guess missing ranks or repeats when either counter is absent", () => {
    const empty = { searches: 0, distinct: 0, mismatch: false, frequent: 0, top: [] };
    expect(summary([], empty).today).toMatchObject({ status: "unavailable", requests: null, topTags: null });
    expect(summary([]).today).toMatchObject({ status: "mismatch", requests: null, repeatSuccesses: null });
    const hours: UsageHourRow[] = [{ hour, kind: "player_search_success", count: "108" }];
    expect(summary(hours, empty).today).toMatchObject({ status: "mismatch", distinctTags: null, topTags: null });
    expect(summary(hours, { ...tags, mismatch: true }).today.repeatSuccesses).toBeNull();
    expect(summary([{ hour, kind: "visit_session", count: "1" }], empty).today).toMatchObject({
      status: "matched", requests: 0, distinctTags: 0, repeatSuccesses: 0, topTags: [],
    });
  });
});
