import { describe, expect, it } from "vitest";
import { calculateRecentBattleSummary } from "./brawlHelpers";
import { statState, statValue } from "./statStatus";

describe("statState", () => {
  it("tells loading, failure, no records and a real value apart", () => {
    expect(statState("loading", true)).toBe("loading");
    expect(statState("loading", false)).toBe("loading");
    expect(statState("failed", true)).toBe("failed");
    expect(statState("failed", false)).toBe("failed");
    expect(statState("ready", false)).toBe("none");
    expect(statState("ready", true)).toBe("value");
    expect(statState("ready")).toBe("value");
    expect(statState("idle", true)).toBe("none");
  });

  it("shows a number only for a real value", () => {
    expect(statValue("value", "0%")).toBe("0%");
    expect(statValue("loading", "0%")).toBe("…");
    expect(statValue("failed", "0%")).toBe("—");
    expect(statValue("none", "0%")).toBe("—");
  });

  it("keeps a real 0% apart from an empty battle log", () => {
    const lost = { battleTime: "20261012T123045.000Z", event: { mode: "gemGrab", map: "Hard Rock Mine" }, battle: { type: "ranked", result: "defeat" } };
    const losses = calculateRecentBattleSummary({ items: [lost, lost] } as never);
    expect(losses).toMatchObject({ total: 2, winRate: 0, bestMode: "" });
    expect(statState("ready", losses.total > 0)).toBe("value");

    const empty = calculateRecentBattleSummary({ items: [] } as never);
    expect(empty).toMatchObject({ total: 0, winRate: 0, bestMode: "" });
    expect(statState("ready", empty.total > 0)).toBe("none");
    expect(statState("failed", calculateRecentBattleSummary(null).total > 0)).toBe("failed");
  });
});
