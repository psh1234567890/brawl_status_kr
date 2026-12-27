import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({ db: {} }));
vi.mock("./usageAnalytics", () => ({ hasUsageAdminAccess: vi.fn() }));
import { growthBattles, growthDates } from "./communityGrowth";

describe("completed Korean calendar periods", () => {
  it("rolls over precisely at local midnight, Monday and New Year's Day", () => {
    const before = new Date("2026-12-27T14:59:59.999Z");
    const after = new Date("2026-12-27T15:00:00.000Z");
    expect(growthDates("day", before).at(-1)).toBe("2026-12-27");
    expect(growthDates("day", after)[0]).toBe("2026-12-14");
    expect(growthDates("week", before).at(-1)).toBe("2026-12-21");
    const week = growthDates("week", after);
    expect([week[0], week[4], week[8]]).toEqual(["2026-11-02", "2026-11-30", "2026-12-28"]);
    const months = growthDates("month", new Date("2026-12-31T15:00:00Z"));
    expect([months[0], months[3], months[6]]).toEqual(["2026-07-01", "2026-10-01", "2027-01-01"]);
    expect(growthDates("day", new Date("2024-03-01T00:00:00Z")).at(-2)).toBe("2024-02-29");
  });
  const dates = growthDates("day", new Date("2026-12-28T00:00:00Z"));
  const row = { kind: "bucket" as const, games: 5, wins: 3, draws: 1, defeats: 1, missing: 0, trophies: 0 };
  it("keeps missing data distinct from zero and computes weighted deltas", () => {
    const result = growthBattles(dates, [{ ...row, name: dates[0] }, { ...row, name: dates[7], wins: 2, defeats: 2 },
      { ...row, name: dates[13], games: 7, missing: 1, trophies: -4 }]);
    expect(result.buckets).toHaveLength(14);
    expect(result.buckets[1]).toMatchObject({ games: 0, trophyChange: null, winRate: null });
    expect(result.previous).toMatchObject({ winRate: 60, trophyChange: 0 });
    expect(result.recent).toMatchObject({ games: 12, unknown: 2, winRate: 50, trophyChange: null, missingTrophies: 1 });
    expect(result.deltaPoints).toBe(-10);
  });
  it("ranks equal ratios jointly, excluding small or unknown samples", () => {
    const group = { ...row, kind: "brawler" as const };
    const result = growthBattles(dates, [
      { ...group, name: "Small", wins: 4, draws: 0, defeats: 0 },
      { ...group, name: "Tiny", wins: 1, draws: 0, defeats: 0 },
      { ...group, name: "B" }, { ...group, name: "A", wins: 6, draws: 2, defeats: 2, games: 10 },
      { ...group, name: "C", wins: 2, defeats: 2 }, { ...group, name: "Unknown" }]);
    expect(result.brawlers.map(g => [g.name, g.rank])).toEqual([["A", 1], ["B", 1], ["C", 3], ["Small", null], ["Tiny", null]]);
    expect(result.deltaPoints).toBeNull();
  });
});
