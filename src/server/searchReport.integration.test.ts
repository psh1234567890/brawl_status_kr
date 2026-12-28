import { readFileSync } from "node:fs";
import { Client } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readSearchSnapshot, summarizeSearch } from "./searchReport";
import { recordSuccessfulSearch } from "./searchTagAnalytics";
import { recordUsageEvents, summarizeUsage } from "./usageAnalytics";

vi.mock("server-only", () => ({}));
const local = vi.hoisted(() => ({ client: undefined as Client | undefined }));
vi.mock("../db", () => ({ db: { get $client() { return local.client; } } }));

const url = process.env.SEARCH_REPORT_TEST_DATABASE_URL;
if (url) {
  const db = new URL(url);
  if (!["postgres:", "postgresql:"].includes(db.protocol) || !["127.0.0.1", "[::1]"].includes(db.hostname)
    || !/^\/\w+_test$/.test(db.pathname) || db.search || db.hash) throw new Error("Isolated loopback test database required");
}
const now = new Date("2026-12-29T03:30:00Z");
const migration = (name: string) => readFileSync("drizzle/" + name + ".sql", "utf8").split("SELECT cron.schedule(")[0];

describe.skipIf(!url)("search reporting with PostgreSQL", () => {
  const client = new Client({ connectionString: url, ssl: false });
  async function report(at = now) {
    const snapshot = await readSearchSnapshot(at);
    const usage = summarizeUsage(snapshot.hours, at);
    return { ...usage, searchReport: summarizeSearch(snapshot, usage),
      recentSearchTags: snapshot.recentSearchTags, searchCountries7Days: snapshot.searchCountries7Days };
  }

  beforeAll(async () => {
    await client.connect();
    local.client = client;
    await client.query("BEGIN");
    await client.query(`CREATE SCHEMA analytics_private;
      DO $$ BEGIN
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
      END $$`);
    for (const name of ["0006_private_usage_hourly", "0010_search_tag_hourly",
      "0011_private_usage_lifetime", "0015_search_tag_country_hourly", "20261227000000_automated_usage"]) {
      await client.query(migration(name));
    }
    await client.query("SET LOCAL search_path TO analytics_private");
    await client.query("SET LOCAL TIME ZONE 'America/New_York'");
  });
  afterAll(async () => {
    try { await client.query("ROLLBACK"); } finally { await client.end(); }
  });
  beforeEach(async () => { await client.query("SAVEPOINT example"); });
  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await client.query("ROLLBACK TO SAVEPOINT example");
  });

  it("deduplicates across hours and KST days, excluding the previous day and future buckets", async () => {
    await client.query(`
      INSERT INTO search_tag_hourly
      SELECT '2026-12-28T15:00Z', 'FIX' || i, CASE WHEN i=1 THEN 88 WHEN i=2 THEN 6 ELSE 1 END, '2026-12-28T15:02Z'
      FROM generate_series(1,15) i;
      INSERT INTO search_tag_hourly VALUES
        ('2026-12-29T03:00Z','FIX1',1,'2026-12-29T03:05Z'),
        ('2026-12-28T14:00Z','FIX1',2,'2026-12-28T14:59Z'),
        ('2026-12-22T15:00Z','FIX16',4,'2026-12-22T15:00Z'),
        ('2026-12-22T14:00Z','TOO_OLD',500,'2026-12-22T14:50Z'),
        ('2026-12-29T04:00Z','FUTURE',500,'2026-12-29T04:00Z');
      INSERT INTO search_tag_country_hourly SELECT hour_bucket, player_tag, 'ZZ', search_count FROM search_tag_hourly;
      INSERT INTO usage_hourly SELECT hour_bucket,'player_search_success',SUM(search_count)
        FROM search_tag_hourly GROUP BY hour_bucket;
      INSERT INTO usage_hourly VALUES
        ('2026-12-28T15:00Z','player_search_error',3), ('2026-12-28T15:00Z','player_search_error_404',3),
        ('2026-12-29T03:00Z','automated_usage_request',12);`);
    const data = await report();
    expect(data.searchReport.today).toMatchObject({
      status: "matched", requests: 111, successes: 108, failures: 3, distinctTags: 15,
      repeatSuccesses: 93, highFrequencyTags: 1, startDay: "2026-12-29",
    });
    expect(data.searchReport.today.topTags?.[0]).toEqual({ playerTag: "FIX1", searchCount: 89, peakHourlyCount: 88 });
    expect(data.searchReport.last7Days).toMatchObject({
      startDay: "2026-12-23", endDay: "2026-12-29", requests: 117, successes: 114,
      distinctTags: 16, repeatSuccesses: 98, highFrequencyTags: 1,
    });
    expect(data.automatedToday).toBe(12);
    expect(data.recentSearchTags).toHaveLength(16);
    expect(data.recentSearchTags[0]).toMatchObject({ playerTag: "FIX1", searchCount: "91",
      countries: [{ countryCode: "ZZ", searchCount: "91" }] });
    expect(data.searchCountries7Days).toEqual([{ countryCode: "ZZ", searchCount: "114" }]);
    expect((await report(new Date("2026-12-28T15:00:00Z"))).searchReport.today.successes).toBe(107);
  });

  it("ranks the entire set even if the busiest tag falls outside the latest 200", async () => {
    await client.query(`
      INSERT INTO search_tag_hourly
      SELECT '2026-12-29T01:00Z','FIX' || i, CASE WHEN i=1 THEN 30 ELSE 1 END,
        timestamptz '2026-12-29T01:00Z' + i * interval '1 second' FROM generate_series(1,205) i;
      INSERT INTO usage_hourly VALUES ('2026-12-29T01:00Z','player_search_success',234);
      INSERT INTO search_tag_country_hourly SELECT hour_bucket, player_tag, 'KR', search_count FROM search_tag_hourly;`);
    const data = await report();
    expect(data.recentSearchTags).toHaveLength(200);
    expect(data.recentSearchTags.some(x => x.playerTag === "FIX1")).toBe(false);
    expect(data.searchReport.today.topTags).toHaveLength(20);
    expect(data.searchReport.today.topTags?.[0].playerTag).toBe("FIX1");
    expect(data.searchReport.today).toMatchObject({ highFrequencyTags: 1, distinctTags: 205, repeatSuccesses: 29 });
    expect(data.searchCountries7Days[0].searchCount).toBe("234");
  });

  it("keeps missing, measured zero, and offsetting hourly gaps distinct", async () => {
    const empty = await report();
    expect(empty.searchReport.today).toMatchObject({ status: "unavailable", requests: null, topTags: null });
    await client.query("INSERT INTO usage_hourly VALUES ('2026-12-29T00:00Z','visit_session',1)");
    const zero = await report();
    expect(zero.searchReport.today).toMatchObject({ status: "matched", requests: 0, repeatSuccesses: 0, topTags: [] });
    await client.query(`
      INSERT INTO usage_hourly VALUES ('2026-12-28T13:00Z','player_search_success',3);
      INSERT INTO search_tag_hourly VALUES ('2026-12-28T14:00Z','FIX1',3,'2026-12-28T14:01Z');`);
    const offset = await report();
    expect(offset.searchReport.today.status).toBe("matched");
    expect(offset.searchReport.last7Days).toMatchObject({ status: "mismatch", requests: 3, observedTagSearches: 3,
      distinctTags: null, repeatSuccesses: null, topTags: null });
    await client.query("INSERT INTO usage_hourly VALUES ('2026-12-29T01:00Z','player_search_success',2)");
    const missing = await report();
    expect(missing.searchReport.today).toMatchObject({ status: "mismatch", successes: 2, repeatSuccesses: null });
  });

  it("counts once across lifetime, tag and country, excludes checks, and rolls back all writes on error", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("BRAWLOOP_NETLIFY_PRODUCTION", undefined);
    const probe = new Request("https://example.test", { headers: { "user-agent": "Brawloop-Production-Smoke/1.0" } });
    await recordSuccessfulSearch("PYLQ", probe);
    await recordUsageEvents(["player_search_error", "player_search_error_5xx"], probe);
    await recordSuccessfulSearch("PYLQ", new Request("https://example.test", { headers: { "user-agent": "Googlebot/2.1" } }));
    await recordSuccessfulSearch("#pylq");
    await recordSuccessfulSearch("PYLQ");
    await client.query("ALTER TABLE search_tag_country_hourly ADD CONSTRAINT reject_write CHECK (search_count <= 2)");
    await client.query("SAVEPOINT fail_country");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await recordSuccessfulSearch("PYLQ");
    expect(warn).toHaveBeenCalledOnce();
    await client.query("ROLLBACK TO SAVEPOINT fail_country");
    const data = await report((await client.query("SELECT now() AS stamp")).rows[0].stamp);
    expect(data.automatedToday).toBe(1);
    expect(data.searchReport.today).toMatchObject({ status: "matched", requests: 2, successes: 2, distinctTags: 1 });
    expect(data.searchCountries7Days[0].searchCount).toBe("2");
    expect((await client.query("SELECT event_count FROM usage_lifetime WHERE event_kind='player_search_success'")).rows[0].event_count).toBe("2");
  });
});
