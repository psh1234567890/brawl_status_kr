import { describe, it, expect, vi } from "vitest";
import { inspectBattleLayout, inspectBattleRows } from "./battle-storage-inspect.mjs";

describe("battle backup layout detection", () => {
  const legacy = { dictionary: false, log_id: false, participant_id: false, log_legacy: true, participant_legacy: true, raw_json: true, jsonb: true };
  const compact = { dictionary: true, log_id: true, participant_id: true, log_legacy: false, participant_legacy: false, raw_json: false, jsonb: true };
  const client = row => ({ query: vi.fn().mockResolvedValue({ rows: [row] }) });
  it("identifies all supported layouts", async () => {
    expect(await inspectBattleLayout(client(legacy))).toEqual({ name: "legacy", key: "battle_fingerprint" });
    expect(await inspectBattleLayout(client({ ...legacy, raw_json: false }))).toEqual({ name: "legacy-jsonb", key: "battle_fingerprint" });
    expect(await inspectBattleLayout(client(compact))).toEqual({ name: "compact-v1", key: "battle_id" });
  });
  it("rejects partial schemas", async () => {
    await expect(inspectBattleLayout(client({ ...legacy, dictionary: true }))).rejects.toThrow("partially migrated");
    await expect(inspectBattleLayout(client({ ...compact, log_legacy: true }))).rejects.toThrow("partially migrated");
    await expect(inspectBattleLayout(client({ ...legacy, jsonb: false }))).rejects.toThrow("partially migrated");
  });
  it("fails on orphan compact rows", async () => {
    const c = client(compact);
    c.query.mockResolvedValueOnce({ rows: [compact] })
      .mockResolvedValueOnce({ rows: [{ total: 1 }] })
      .mockResolvedValueOnce({ rows: [{ total: 1 }] })
      .mockResolvedValueOnce({ rows: [{ total: 1 }] })
      .mockResolvedValueOnce({ rows: [{ total: "1" }] });
    await expect(inspectBattleRows(c)).rejects.toThrow("orphan");
  });
});
