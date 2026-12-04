import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ query: vi.fn(), deleteImage: vi.fn() }));
vi.mock("../db", () => ({ db: { $client: { query: mocks.query } } }));
vi.mock("./communityImageStore", () => ({ deleteCommunityImageObject: mocks.deleteImage }));

import { cleanupExpiredAccountData, cleanupCommunityImages, runAccountMaintenance } from "./accountMaintenance";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("account retention maintenance", () => {
  it("deletes only expired rows across each retention-managed table", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [{ account_tables_exist: true, safety_ledger_exists: true }] });
    mocks.query.mockResolvedValueOnce({ rows: [{ sessions: "2", verifications: "3", receipts: "4", rate_limits: "5", tombstones: "6", safety_ledger: "7" }] });
    expect(await cleanupExpiredAccountData()).toEqual({ cleaned: true, counts: {
      sessions: 2, verifications: 3, receipts: 4, rateLimits: 5, tombstones: 6, safetyLedger: 7,
    } });
    const sql = mocks.query.mock.calls[1][0] as string;
    for (const table of ["public.auth_sessions", "public.auth_verifications", "public.account_sync_receipts", "public.account_rate_limits", "public.account_deletion_tombstones", "account_safety.deletion_ledger"]) {
      expect(sql).toContain("DELETE FROM " + table + " WHERE expires_at <= now()");
    }
    expect(sql.match(/DELETE FROM/g)).toHaveLength(6);
    expect(sql).not.toContain("DELETE FROM public.auth_users");
  });

  it("does not touch the safety ledger when it has not been installed", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [{ account_tables_exist: true, safety_ledger_exists: false }] });
    mocks.query.mockResolvedValueOnce({ rows: [{ sessions: "0", verifications: "0", receipts: "0", rate_limits: "0", tombstones: "0", safety_ledger: "0" }] });
    expect(await cleanupExpiredAccountData()).toMatchObject({ cleaned: true, counts: { safetyLedger: 0 } });
    expect(mocks.query.mock.calls[1][0]).not.toContain("DELETE FROM account_safety.deletion_ledger");
  });

  it("skips image maintenance too if account schema is not installed", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [{ account_tables_exist: false, safety_ledger_exists: false }] });
    expect(await runAccountMaintenance()).toMatchObject({ cleaned: false, reason: "ACCOUNT_SCHEMA_NOT_INSTALLED", images: { expired: 0, deleted: 0, retry: 0 } });
    expect(mocks.query).toHaveBeenCalledTimes(1);
    expect(mocks.deleteImage).not.toHaveBeenCalled();
  });

  it("retains failed object deletions for retry, removing only acknowledged objects", async () => {
    mocks.query.mockResolvedValueOnce({ rowCount: 1 });
    mocks.query.mockResolvedValueOnce({ rows: [{ object_path: "synthetic/a" }, { object_path: "synthetic/b" }] });
    mocks.query.mockResolvedValueOnce({ rowCount: 1 });
    mocks.deleteImage.mockRejectedValueOnce(new Error("temporary")).mockResolvedValueOnce(undefined);
    expect(await cleanupCommunityImages()).toEqual({ expired: 1, deleted: 1, retry: 1 });
    expect(mocks.query.mock.calls[0][0]).toContain("post_id IS NULL AND comment_id IS NULL");
    expect(mocks.query.mock.calls[0][0]).toContain("interval '24 hours'");
    expect(mocks.query.mock.calls[1][0]).toContain("NOT EXISTS");
    expect(mocks.query.mock.calls[2]).toEqual(["DELETE FROM public.community_image_objects WHERE object_path = $1", ["synthetic/b"]]);
    expect(mocks.query).toHaveBeenCalledTimes(3);
  });

  it("does no work after an already expired deadline", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(runAccountMaintenance(controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.deleteImage).not.toHaveBeenCalled();
  });
});
