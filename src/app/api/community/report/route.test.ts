import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const { query, consume } = vi.hoisted(() => ({ query: vi.fn(), consume: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../../../db", () => ({ db: { $client: { query } } }));
vi.mock("../../../../server/accountRateLimit", async importOriginal => ({
  ...await importOriginal<typeof import("../../../../server/accountRateLimit")>(),
  consumeAccountRateLimits: consume,
}));

const origin = "http://localhost:3020";
const entry = { id: "11111111-1111-4111-8111-111111111111", kind: "comment", reason: "privacy" };
function report(body: unknown = entry, source = origin, type = "application/json") {
  return POST(new Request(origin + "/api/community/report", {
    method: "POST", headers: { Origin: source, "Content-Type": type }, body: JSON.stringify(body),
  }));
}

beforeEach(() => {
  for (const name of ["SITE_ID", "SITE_NAME", "VERCEL", "NETLIFY", "COMMUNITY_GUEST_WRITES"]) vi.stubEnv(name, undefined);
  vi.stubEnv("COMMUNITY_REPORTS_ENABLED", "1");
  query.mockResolvedValue({ rowCount: 1 });
  consume.mockResolvedValue({ allowed: true });
});
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

it("returns a receipt without disclosing identities or a moderation decision", async () => {
  for (const kind of ["post", "comment"]) {
    const response = await report({ ...entry, kind });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "received" });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-robots-tag")).toContain("noindex");
    expect(query).toHaveBeenLastCalledWith(expect.any(String), [entry.id, 4]);
  }
});

it("rejects extra details, malformed reasons, oversized bodies and requests from other sites", async () => {
  expect((await report(entry, "https://example.invalid")).status).toBe(403);
  expect((await report(entry, origin, "text/plain")).status).toBe(415);
  expect((await report({ ...entry, reason: "x".repeat(1025) })).status).toBe(413);
  for (const body of [{ ...entry, email: "test@example.invalid" }, { ...entry, reason: "unknown" }, { ...entry, id: "" }]) {
    expect((await report(body)).status).toBe(400);
  }
  expect(query).not.toHaveBeenCalled();
});

it("keeps unavailable targets, rate limits and temporary failures distinct without echoing internal details", async () => {
  vi.stubEnv("COMMUNITY_REPORTS_ENABLED", "0");
  expect((await report()).status).toBe(404);
  expect(consume).not.toHaveBeenCalled();
  vi.stubEnv("COMMUNITY_REPORTS_ENABLED", "1");
  consume.mockResolvedValueOnce({ allowed: false, retryAfter: 90 });
  const limited = await report();
  expect(limited.status).toBe(429);
  expect(limited.headers.get("retry-after")).toBe("90");
  expect(await limited.json()).toEqual({ error: "RATE_LIMITED" });
  expect(query).not.toHaveBeenCalled();
  query.mockResolvedValueOnce({ rowCount: 0 });
  expect((await report()).status).toBe(404);
  query.mockRejectedValueOnce(new Error("private internal error"));
  const failed = await report();
  expect(failed.status).toBe(503);
  expect(await failed.json()).toEqual({ error: "COMMUNITY_UNAVAILABLE" });
});
