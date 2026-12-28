import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAuthenticatedAccount: vi.fn(),
  readSearchSnapshot: vi.fn(),
  readUsageLifetime: vi.fn(),
  summarizeUsage: vi.fn(),
  summarizeLifetime: vi.fn(),
  summarizeEngagement: vi.fn(),
  summarizeProductFunnel: vi.fn(),
  hasUsageAdminAccess: vi.fn(),
  summarizeSearch: vi.fn(),
  readApiPerformanceHours: vi.fn(),
}));
vi.mock("../../../../server/searchReport", () => ({
  readSearchSnapshot: mocks.readSearchSnapshot, summarizeSearch: mocks.summarizeSearch,
}));
vi.mock("../../../../server/account", () => ({ getAuthenticatedAccount: mocks.getAuthenticatedAccount }));
vi.mock("../../../../server/usageAnalytics", () => ({
  hasUsageAdminAccess: mocks.hasUsageAdminAccess,
  readUsageLifetime: mocks.readUsageLifetime,
  summarizeUsage: mocks.summarizeUsage,
  summarizeLifetime: mocks.summarizeLifetime,
  summarizeEngagement: mocks.summarizeEngagement,
  summarizeProductFunnel: mocks.summarizeProductFunnel,
}));
import { GET } from "./route";
vi.mock("../../../../server/apiPerformance", () => ({
  readApiPerformanceHours: mocks.readApiPerformanceHours,
}));

describe("private analytics dashboard API", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getAuthenticatedAccount.mockResolvedValue({ userId: "allowed" });
    mocks.hasUsageAdminAccess.mockResolvedValue(false);
    mocks.readSearchSnapshot.mockResolvedValue({ hours: [], recentSearchTags: [], searchCountries7Days: [] });
    mocks.summarizeSearch.mockReturnValue({ timeZone: "Asia/Seoul" });
    mocks.readUsageLifetime.mockResolvedValue([]);
    mocks.readApiPerformanceHours.mockResolvedValue([]);
    mocks.summarizeUsage.mockReturnValue({ today: { visits: 0 } });
    mocks.summarizeLifetime.mockReturnValue({ allTime: { visits: 0 }, trackingStartedAt: null });
  });
  const request = () => new Request("https://www.brawl-o1.site/api/admin/usage");

  it("fails closed when the database allowlist has no administrator", async () => {
    expect((await GET(request())).status).toBe(404);
    expect(mocks.getAuthenticatedAccount).toHaveBeenCalledOnce();
    expect(mocks.hasUsageAdminAccess).toHaveBeenCalledWith("allowed");
    expect(mocks.readSearchSnapshot).not.toHaveBeenCalled();
    expect(mocks.readUsageLifetime).not.toHaveBeenCalled();
    expect(mocks.readApiPerformanceHours).not.toHaveBeenCalled();
  });
  it("hides data from non-admin users even after login", async () => {
    const response = await GET(request());
    expect(response.status).toBe(404);
    expect(mocks.readSearchSnapshot).not.toHaveBeenCalled();
  });
  it("requires an authenticated session", async () => {
    mocks.getAuthenticatedAccount.mockRejectedValue(new Error("LOGIN_REQUIRED"));
    const response = await GET(request());
    expect(response.status).toBe(404);
    expect(mocks.readSearchSnapshot).not.toHaveBeenCalled();
  });
  it("does not cache valid admin reports", async () => {
    mocks.hasUsageAdminAccess.mockResolvedValue(true);
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
    expect(await response.json()).toEqual({
      today: { visits: 0 },
      allTime: { visits: 0 },
      trackingStartedAt: null,
      searchReport: { timeZone: "Asia/Seoul" },
      recentSearchTags: [],
      searchCountries7Days: [],
      apiPerformance24h: [],
      apiPerformance7d: [],
    });
    expect(mocks.readSearchSnapshot).toHaveBeenCalledOnce();
    expect(mocks.summarizeUsage).toHaveBeenCalledWith([], mocks.readSearchSnapshot.mock.calls[0][0]);
    expect(mocks.readUsageLifetime).toHaveBeenCalledOnce();
    expect(mocks.readApiPerformanceHours).toHaveBeenCalledTimes(2);
  });
});
