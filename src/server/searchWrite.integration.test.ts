import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { POST } from "../app/api/player/matches/route";
import { GET } from "../app/api/account/route";
import { saveBattleLogs } from "./battleLogs";
import { saveCompactBattleBatch } from "./compactBattleStorage";

const fixture = vi.hoisted(() => ({ db: {} as ReturnType<typeof drizzle>, sample: 0, sessions: 0 }));
vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({ get db() { return fixture.db; } }));
vi.mock("./apiPerformance", () => ({ scheduleApiPerformance: () => {} }));
vi.mock("./upstream", () => ({
  fetchBrawlApiSnapshot: async () => ({ data: { items: matches(fixture.sample) }, freshness: { status: "fresh" } }),
  UpstreamApiError: class extends Error {},
}));
vi.mock("./auth", () => ({
  areAccountsEnabled: () => true, getAccountsMode: () => "on", isAccountSyncEnabled: () => true,
  isDeletionGoogleSubjectAllowed: () => true,
  getAccountPolicyVersions: () => null, getAccountEligibilityPolicyTexts: () => null,
  getAccountEligibilityRules: () => null,
  getAuth: () => ({ api: { getSession: async () => {
    fixture.sessions++;
    const { rows } = await fixture.db.$client.query("SELECT id FROM public.auth_users LIMIT 1");
    return { user: rows[0], session: { id: "test", createdAt: new Date(), expiresAt: new Date(Date.now() + 60000) } };
  } } }),
}));

function matches(n: number) {
  const players = ["2PYLQ", "88Q2YUUU", "888Q2222", "92YY22LL", "8QY8LPPL", "98PQ22RP"]
    .map((tag, i) => ({ tag: "#" + tag, brawler: { id: i + 1, name: "PLAYER" + i, power: 11, trophies: 500 } }));
  return Array.from({ length: 25 }, (_, i) => ({
    battleTime: "20261201T00" + String(n).padStart(2, "0") + String(i).padStart(2, "0") + ".000Z",
    event: { mode: "brawlBall", map: "Fixture • 브롤 볼" },
    battle: { type: "ranked", result: "victory", teams: [players.slice(0, 3), players.slice(3)] },
  }));
}

const url = process.env.SEARCH_WRITE_TEST_URL;
if (url) {
  const u = new URL(url);
  if (u.hostname !== "127.0.0.1" || u.pathname !== "/brawloop_compact_write_test" ||
      u.search || !["postgres:", "postgresql:"].includes(u.protocol)) throw new Error("Unsafe fixture target");
}

describe.skipIf(!url)("isolated search writes and account reads", () => {
  const pool = new Pool({ connectionString: url });
  let created = false;
  beforeAll(async () => {
    vi.stubEnv("BRAWLOOP_BATTLE_STORAGE_LAYOUT", "auto");
    vi.stubEnv("ACCOUNT_RATE_LIMIT_SECRET", "test-secret-only-for-local-integration-tests");
    vi.stubEnv("VERCEL", "1");
    fixture.db = drizzle(pool);
    // One implicit transaction. Fail if any preexisting object would be touched.
    await pool.query(`
      CREATE TABLE public.battle_identities (id serial PRIMARY KEY, fingerprint text UNIQUE NOT NULL);
      CREATE TABLE public.battle_logs (
        id serial PRIMARY KEY, player_tag text, battle_time text, battle_timestamp timestamptz,
        battle_id int NOT NULL REFERENCES public.battle_identities, player_team_index int,
        meta_perspective_only boolean, mode text, map text, brawler_id int, brawler_name text,
        result text, rank int, trophy_change int, battle_detail_json jsonb,
        UNIQUE(player_tag,battle_time), UNIQUE(player_tag,battle_id));
      CREATE TABLE public.battle_team_participants (
        battle_id int NOT NULL REFERENCES public.battle_identities, battle_timestamp timestamptz,
        mode text, map text, team_index int, player_tag text NOT NULL, brawler_id int,
        brawler_name text, result text, UNIQUE(battle_id, team_index, player_tag));
      CREATE TABLE public.auth_users (id uuid, name text, profile_revision int, default_player_tag text,
        onboarding_completed_at timestamptz, terms_version text, privacy_notice_version text, eligibility_policy_version text);
      INSERT INTO public.auth_users(id,name,profile_revision) VALUES ('11111111-1111-4111-8111-111111111111','fixture',1);
      CREATE TABLE public.auth_accounts AS SELECT id AS user_id, 'test' AS account_id, 'google' AS provider_id FROM public.auth_users;
      CREATE TABLE public.account_rate_limits (scope text, subject_hash text, window_start timestamptz,
        request_count int, expires_at timestamptz, PRIMARY KEY(scope,subject_hash,window_start));
    `);
    created = true;
  });
  afterAll(async () => {
    if (created) await pool.query("DROP TABLE public.battle_team_participants, public.battle_logs, public.battle_identities, public.account_rate_limits, public.auth_accounts, public.auth_users");
    await pool.end();
    vi.unstubAllEnvs();
  });

  it("times fresh snapshots and authenticated reads with real rate limits", async () => {
    const timings = { post: [] as number[], account: [] as number[] };
    for (let n = 0; n < 35; n++) {
      fixture.sample = n;
      const headers = { origin: "http://localhost", "x-vercel-forwarded-for": "192.0.2." + (n + 1) };
      const request = new Request("http://localhost/api/player/matches?tag=2PYLQ", { headers, method: "POST" });
      const start = performance.now();
      const post = await POST(request);
      const elapsed = performance.now() - start;
      expect((await post.json()).storageStatus).toBe("saved");
      expect(post.headers.get("Cache-Control")).toBe("no-store");
      const read = new Request("http://localhost/api/account", { headers });
      const t = performance.now();
      const account = await GET(read);
      const readMs = performance.now() - t;
      expect(await account.json()).toMatchObject({ state: "account", account: { nickname: "fixture" } });
      expect(account.headers.get("Cache-Control")).toBe("private, no-store");
      if (n >= 5) { timings.post.push(elapsed); timings.account.push(readMs); }
    }
    for (const [name, values] of Object.entries(timings)) {
      values.sort((a, b) => a - b);
      console.log(name, { n: values.length, median: (values[14] + values[15]) / 2, p90: values[26] });
    }
    console.log("session lookups", fixture.sessions);
    expect((await pool.query("SELECT sum(request_count)::int AS n FROM public.account_rate_limits")).rows[0].n).toBe(105);
  }, 30000);

  it("deduplicates racing writers, preserves all sides and rolls back invalid participants", async () => {
    const items = matches(45) as Parameters<typeof saveBattleLogs>[1];
    await Promise.all(Array.from({ length: 6 }, () => saveBattleLogs("2PYLQ", items)));
    await expect(saveCompactBattleBatch([{
      battleFingerprint: "fail", playerTag: "bad", battleTime: "bad", mode: "bad", map: "bad", brawlerName: "bad",
    }], [{ battleFingerprint: "fail", playerTag: null as unknown as string, teamIndex: 1,
      mode: "bad", map: "bad", brawlerName: "bad", result: "victory" }])).rejects.toThrow();
    const check = await pool.query(`SELECT
      (SELECT count(*)::int FROM public.battle_identities WHERE fingerprint='fail') AS failed,
      (SELECT count(*)::int FROM public.battle_logs WHERE player_tag='bad') AS bad,
      count(DISTINCT l.battle_id)::int AS matches, count(*)::int AS players,
      count(*) FILTER (WHERE p.result='victory')::int AS wins
      FROM public.battle_logs l JOIN public.battle_team_participants p USING (battle_id)
      WHERE l.battle_time LIKE '20261201T0045%' AND l.battle_detail_json->>'battleTime'=l.battle_time`);
    expect(check.rows[0]).toEqual({ failed: 0, bad: 0, matches: 25, players: 150, wins: 75 });
  });
});
