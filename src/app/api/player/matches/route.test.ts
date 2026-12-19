import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// Keep the production server-only guard; mock it only in this server test.
vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), save: vi.fn(), sharedLimit: vi.fn() }));
vi.mock("../../../../server/upstream", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../../../server/upstream")>(),
  fetchBrawlApiSnapshot: mocks.fetch,
}));
vi.mock("../../../../server/battleLogs", () => ({ saveBattleLogs: mocks.save }));
vi.mock("../../../../server/sharedPublicRateLimit", () => ({ rejectSharedPublicRateLimit: mocks.sharedLimit }));
import { clearRateLimitBucketsForTest } from "../../../../server/rateLimit";
import { UpstreamApiError } from "../../../../server/upstream";
import { GET, POST } from "./route";

function request(method = "POST", origin = "https://example.test", tag = "2PYLQ") {
  return new Request(`https://example.test/api/player/matches?tag=${tag}`, {
    method, headers: { origin, "sec-fetch-site": "same-origin" },
  });
}
const items = [{ battleTime: "20261010T000000.000Z" }];
describe("battle lookup and persistence isolation", () => {
  beforeEach(() => {
    clearRateLimitBucketsForTest();
    vi.resetAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.fetch.mockResolvedValue({ data: { items }, freshness: { status: "live", fetchedAt: "2026-10-10T00:00:00Z" } });
    mocks.save.mockResolvedValue(undefined);
    mocks.sharedLimit.mockResolvedValue(null);
  });
  afterEach(() => vi.restoreAllMocks());

  it("emits only fixed stage names, outcomes and durations when opted in", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      vi.stubEnv("BRAWLOOP_SEARCH_TIMING", "0");
      await POST(request());
      expect(info).not.toHaveBeenCalled();
      vi.stubEnv("BRAWLOOP_SEARCH_TIMING", "1");
      mocks.save.mockRejectedValue(new Error("sensitive database detail"));
      await POST(request("POST", "https://example.test", "88PQ"));
      const stages = info.mock.calls.map(([value]) => JSON.parse(value));
      expect(stages).toEqual(["matches.limit", "matches.upstream", "matches.save"].map(stage => ({
        event: "search_stage", stage, ok: stage !== "matches.save", durationMs: expect.any(Number),
      })));
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("still returns authentic battles when database persistence is unavailable", async () => {
    mocks.save.mockRejectedValue(new Error("sensitive database detail"));
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ items, storageStatus: "unavailable" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(String(vi.mocked(console.warn).mock.calls)).not.toContain("sensitive database detail");
  });

  it("does not rewrite stale battles and preserves the original fetched timestamp", async () => {
    mocks.fetch.mockResolvedValue({ data: { items }, freshness: { status: "stale", fetchedAt: "2026-10-10T00:00:00Z" } });
    const response = await POST(request());
    expect(await response.json()).toMatchObject({ storageStatus: "skipped-stale", dataFreshness: { status: "stale", fetchedAt: "2026-10-10T00:00:00Z" } });
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("keeps GET read-only and POST origin protection intact", async () => {
    expect((await GET(request("GET"))).status).toBe(200);
    expect(mocks.save).not.toHaveBeenCalled();
    expect((await POST(request("POST", "https://attacker.test"))).status).toBe(403);
    expect(mocks.fetch).toHaveBeenCalledOnce();
  });

  it("blocks expensive saves when the shared limiter rejects, before fetching upstream", async () => {
    mocks.sharedLimit.mockResolvedValueOnce(new Response(null, { status: 429 }));
    expect((await POST(request())).status).toBe(429);
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.sharedLimit).toHaveBeenCalledWith(expect.any(Request), "public-matches-save", 15);
  });

  it("rejects invalid tags without a shared database check", async () => {
    expect((await POST(request("POST", "https://example.test", "INVALID"))).status).toBe(400);
    expect(mocks.sharedLimit).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("coalesces overlapping and repeated saves of the same snapshot for the same tag", async () => {
    const responses = await Promise.all([POST(request()), POST(request())]);
    for (const response of responses) expect(await response.json()).toMatchObject({ storageStatus: "saved" });
    await POST(request());
    expect(mocks.save).toHaveBeenCalledOnce();
    await POST(request("POST", "https://example.test", "2PP"));
    mocks.fetch.mockResolvedValue({ data: { items }, freshness: { status: "live" } });
    await POST(request());
    expect(mocks.save).toHaveBeenCalledTimes(3);
  });

  it("retries saving the same snapshot after a failed write", async () => {
    mocks.save.mockRejectedValueOnce(new Error("fixture"));
    expect(await (await POST(request())).json()).toMatchObject({ storageStatus: "unavailable" });
    expect(await (await POST(request())).json()).toMatchObject({ storageStatus: "saved" });
    expect(mocks.save).toHaveBeenCalledTimes(2);
  });

  it("preserves a genuine not-found response", async () => {
    mocks.fetch.mockRejectedValue(new UpstreamApiError(404, "Not found"));
    expect((await POST(request())).status).toBe(404);
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
