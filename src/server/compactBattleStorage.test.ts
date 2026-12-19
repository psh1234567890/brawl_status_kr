import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { getBattleStorageLayout } from "./battleStorageLayout";
import { buildIdentityInsert, buildCompactLogInsert, buildCompactParticipantInsert } from "./compactBattleStorage";
import { buildCounterStatsQuery, buildTeamCompStatsQuery } from "./metaStats";

const dialect = new PgDialect();

describe("compact battle storage contracts", () => {
  it("is opt-in and rejects unknown layouts", () => {
    expect(getBattleStorageLayout({})).toBe("legacy");
    expect(getBattleStorageLayout({ NODE_ENV: "production" })).toBe("auto");
    expect(getBattleStorageLayout({ BRAWLOOP_BATTLE_STORAGE_LAYOUT: "auto" })).toBe("auto");
    expect(getBattleStorageLayout({ BRAWLOOP_BATTLE_STORAGE_LAYOUT: "compact-v1" })).toBe("compact-v1");
    expect(() => getBattleStorageLayout({ BRAWLOOP_BATTLE_STORAGE_LAYOUT: "invalid" })).toThrow();
  });

  it("parameterizes full identities and uses conflict-safe insertion", () => {
    const query = dialect.sqlToQuery(buildIdentityInsert(["fixture|a", "fixture|b"]));
    expect(query.params).toEqual([JSON.stringify(["fixture|a", "fixture|b"])]);
    expect(query.sql).not.toContain("fixture|a");
    expect(query.sql).toContain("ON CONFLICT (fingerprint) DO NOTHING");
  });

  it("writes JSONB and integer battle IDs without the duplicate text column", () => {
    const logs = dialect.sqlToQuery(buildCompactLogInsert([]));
    const participants = dialect.sqlToQuery(buildCompactParticipantInsert([]));
    for (const q of [logs, participants]) {
      expect(q.sql).toContain("battle_id");
      expect(q.sql).toContain("LEFT JOIN public.battle_identities");
      expect(q.sql).toContain("ON CONFLICT DO NOTHING");
      expect(q.params).toEqual(["[]"]);
    }
    expect(logs.sql).toContain("battle_detail_json");
    expect(logs.sql).not.toMatch(/\bbattle_detail\b/);
  });

  it("shares matching metadata without losing duplicate rows or different source details", () => {
    const player = { battleFingerprint: "abc|한글", map: "A", mode: "test", battleTimestamp: new Date(0),
      playerTag: "TEST", brawlerName: "B", result: "draw", teamIndex: 1 };
    const query = dialect.sqlToQuery(buildCompactParticipantInsert([
      player, { ...player, map: "B" }, { ...player, battleTimestamp: new Date(0) }, { ...player, battleTimestamp: null },
    ]));
    const batches = JSON.parse(query.params[0] as string);
    expect(batches).toMatchObject([
      { fingerprint: player.battleFingerprint, map: "A", players: [{ playerTag: "TEST" }, { playerTag: "TEST" }] },
      { map: "B", players: [{ playerTag: "TEST" }] },
      { map: "A", battleTimestamp: null, players: [{ playerTag: "TEST" }] },
    ]);
    expect(query.sql).not.toContain(player.battleFingerprint);
  });

  it("uses only a fixed integer identifier for compact stats", () => {
    const counter = dialect.sqlToQuery(buildCounterStatsQuery("SHELLY", "compact-v1"));
    const team = dialect.sqlToQuery(buildTeamCompStatsQuery("Test Map", "compact-v1"));
    expect(counter.sql).toContain("target_teams.battle_id = participants.battle_id");
    expect(team.sql).toContain("GROUP BY battle_id, map, team_index, result");
    for (const q of [counter, team]) expect(q.sql).not.toContain("battle_fingerprint");
  });

  it("writes the original fingerprint and only JSONB in the intermediate layout", () => {
    const logs = dialect.sqlToQuery(buildCompactLogInsert([], "fingerprint"));
    expect(logs.sql).toContain("battle_fingerprint");
    expect(logs.sql).toContain("battle_detail_json");
    expect(logs.sql).not.toMatch(/\bbattle_detail\b|\bbattle_identities\b/);
    expect(logs.params).toEqual(["[]"]);
  });
});
