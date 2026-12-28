import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({ db: {} }));
import { communityCapabilities, communitySubject, guestAccess } from "./communityAccess";
import { POST as report } from "../app/api/community/report/route";
import { POST as guest } from "../app/api/community/guest/route";
import { NextRequest } from "next/server";

beforeEach(() => {
  for (const key of ["COMMUNITY_GUEST_WRITES", "COMMUNITY_GUEST_WITHDRAWALS", "COMMUNITY_REPORTS_ENABLED",
    "SITE_ID", "SITE_NAME", "NETLIFY", "VERCEL", "CI"]) vi.stubEnv(key,undefined);
});
afterEach(() => { vi.unstubAllEnvs(); });

function request(headers: Record<string,string> = {}, origin = "https://example.invalid") {
  return new NextRequest(origin+"/api/community/guest", {method:"POST", headers:{Origin:origin,...headers}});
}

it("keeps publishing, reporting and withdrawal-only modes independent", () => {
  const local = request({}, "http://localhost:3020");
  expect(communityCapabilities(local,true)).toEqual({});
  vi.stubEnv("COMMUNITY_REPORTS_ENABLED","1");
  expect(communityCapabilities(local,false)).toEqual({communityReportsEnabled:true});
  expect(communityCapabilities(local,true)).toEqual({communityReportsEnabled:true});
  vi.stubEnv("COMMUNITY_REPORTS_ENABLED","0");
  vi.stubEnv("COMMUNITY_GUEST_WITHDRAWALS","1");
  expect(communityCapabilities(local,true)).toEqual({communityGuestWithdrawalEnabled:true});
  expect(communityCapabilities(local,false)).toEqual({});
  vi.stubEnv("COMMUNITY_GUEST_WRITES","1");
  expect(guestAccess()).toEqual({write:true,withdraw:true,report:true});
  expect(communityCapabilities(local,false)).not.toHaveProperty("communityGuestWithdrawalEnabled");
});

it("requires the platform address on hosted requests and shares a single network bucket", async () => {
  vi.stubEnv("SITE_ID","test");
  vi.stubEnv("SITE_NAME","test");
  vi.stubEnv("COMMUNITY_GUEST_WRITES","1");
  for (const value of ["", "invalid", "192.0.2.1, 192.0.2.2"]) {
    const req = request({"x-nf-client-connection-ip":value, "x-forwarded-for":"192.0.2.10"});
    expect(communityCapabilities(req,true)).toEqual({});
    expect((await report(req)).status).toBe(503);
    expect((await guest(req)).status).toBe(503);
  }
  expect(communitySubject(request({}, "http://localhost:3020"))).toBeNull();
  for (const forwarded of ["192.0.2.11", "192.0.2.12"]) {
    const req = request({"x-nf-client-connection-ip":"192.0.2.9","x-forwarded-for":forwarded});
    expect(communitySubject(req)).toBe("192.0.2.9");
    expect(communityCapabilities(req,true).communityGuestEnabled).toBe(true);
  }
});

it("never accepts a supplied address outside the hosting context", () => {
  expect(communitySubject(request({"x-nf-client-connection-ip":"192.0.2.1"}))).toBeNull();
  vi.stubEnv("NODE_ENV","production");
  expect(communitySubject(request({},"http://localhost:3020"))).toBeNull();
});
