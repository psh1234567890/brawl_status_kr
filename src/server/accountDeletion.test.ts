import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ query: vi.fn(), getSession: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({ db: { $client: { query: mocks.query } } }));
vi.mock("./auth", () => ({
  getAuth: () => ({ api: { getSession: mocks.getSession } }),
  isDeletionGoogleSubjectAllowed: (subject: string) => subject === "synthetic-subject",
  getAccountPolicyVersions: () => null,
  getAccountEligibilityPolicyTexts: () => null,
  getAccountEligibilityRules: () => null,
}));

import { readAuthenticatedDeletionStatus, readDeletionReauthForCurrentSession } from "./accountDeletion";

const userId = "00000000-0000-4000-8000-000000000001";
const otherId = "00000000-0000-4000-8000-000000000002";
const cookieRequest = () => new Request("http://localhost/api/account", {
  headers: { cookie: "brawl-account-deletion=" + "a".repeat(43) },
});

function storedIntent(overrides: Record<string, unknown> = {}) {
  return {
    id: "synthetic-verification", value: JSON.stringify({
      flow: "existing-session", userId, initiatingSessionId: "original-session",
      googleSubject: "synthetic-subject", callbackURL: "/account",
      originalSessionExpiresAt: new Date(Date.now() + 60_000).toISOString(),
      status: "verified", stateHash: "a".repeat(64),
      startedAt: new Date(Date.now() - 2_000).toISOString(),
      verifiedAt: new Date(Date.now() - 500).toISOString(), verifiedSessionId: "fresh-session",
      ...overrides,
    }),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSession.mockResolvedValue({
    user: { id: userId },
    session: { id: "fresh-session", createdAt: new Date(Date.now() - 1_000), expiresAt: new Date(Date.now() + 60_000) },
  });
  mocks.query.mockImplementation(async (sql: string) => ({
    rows: sql.includes("auth_accounts") ? [{ account_id: "synthetic-subject" }] : [],
  }));
});

describe("server-owned deletion activity", () => {
  it("reuses the authenticated session only for status and still checks the Google identity", async () => {
    const account = { userId, sessionId: "fresh-session", sessionCreatedAt: new Date(Date.now() - 1_000) };
    mocks.query.mockResolvedValueOnce({ rows: [{ id: userId, google_subject: "synthetic-subject" }] })
      .mockResolvedValueOnce({ rows: [storedIntent()] });
    expect(await readAuthenticatedDeletionStatus(cookieRequest(), account)).toMatchObject({ ready: true });
    expect(mocks.getSession).not.toHaveBeenCalled();
    expect(mocks.query).toHaveBeenCalledWith(expect.stringContaining("auth_accounts"), [userId]);
    mocks.query.mockResolvedValueOnce({ rows: [] });
    await expect(readAuthenticatedDeletionStatus(cookieRequest(), account)).rejects.toThrow();
  });

  it("loads profile and identity once without a deletion cookie, keeping the subject private", async () => {
    const account = { userId, sessionId: "fresh-session", sessionCreatedAt: new Date() };
    const request = new Request("http://localhost/api/account");
    const row = { id: userId, name: "Player", profile_revision: 8, google_subject: "synthetic-subject" };
    mocks.query.mockResolvedValueOnce({ rows: [row] });
    const status = await readAuthenticatedDeletionStatus(request, account);
    expect(status).toMatchObject({ profile: { id: userId, nickname: "Player", profileRevision: 8 }, ready: false, intentActive: false });
    expect(JSON.stringify(status)).not.toContain(row.google_subject);
    expect(mocks.query).toHaveBeenCalledTimes(1);
    expect(mocks.query).toHaveBeenCalledWith(expect.stringContaining("provider_id = 'google'"), [userId]);
    mocks.query.mockResolvedValueOnce({ rows: [{ ...row, google_subject: "disallowed" }] });
    await expect(readAuthenticatedDeletionStatus(request, account)).rejects.toMatchObject({ status: 403 });
  });

  it("ignores absent, consumed or expired intents without approving deletion", async () => {
    const result = await readDeletionReauthForCurrentSession(cookieRequest());
    expect(result).toMatchObject({ ready: false, intentActive: false });
    expect(mocks.query.mock.calls.some(([sql]) => sql.includes("expires_at > now()"))).toBe(true);
  });

  it("keeps a mismatched active intent visible without making it deletion proof", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [{ account_id: "synthetic-subject" }] })
      .mockResolvedValueOnce({ rows: [storedIntent({ userId: otherId })] });
    expect(await readDeletionReauthForCurrentSession(cookieRequest())).toMatchObject({ ready: false, intentActive: true });
  });

  it("requires the same session for an active verified intent", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [{ account_id: "synthetic-subject" }] })
      .mockResolvedValueOnce({ rows: [storedIntent({ verifiedSessionId: "other-session" })] });
    expect(await readDeletionReauthForCurrentSession(cookieRequest())).toMatchObject({ ready: false, intentActive: true });
  });

  it("reports readiness only for the same Google identity and fresh session", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [{ account_id: "synthetic-subject" }] })
      .mockResolvedValueOnce({ rows: [storedIntent()] });
    expect(await readDeletionReauthForCurrentSession(cookieRequest())).toMatchObject({ ready: true, intentActive: true });
  });
});
