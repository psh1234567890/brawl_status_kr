import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";
import { inspectBattleRows } from "../battle-storage-inspect.mjs";

const phases = new Map([
  ["drop-duplicate-json", { input: "legacy", output: "legacy-jsonb", sql: "drop-duplicate-battle-json.sql" }],
  ["reclaim-json-space", { input: "legacy-jsonb", output: "legacy-jsonb" }],
  ["normalize-identities", { input: "legacy-jsonb", output: "compact-v1", sql: "normalize-battle-identities.sql" }],
]);
const [phase, manifestPath] = process.argv.slice(2);
const plan = phases.get(phase);
const { BRAWLOOP_COMPACTION_DATABASE_URL, BRAWLOOP_COMPACTION_PROJECT,
  BRAWLOOP_COMPACTION_CA_FILE, BRAWLOOP_COMPACTION_DEPLOYMENT_SHA,
  BRAWLOOP_COMPACTION_FREE_BYTES } = process.env;

async function verifyBackup() {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const age = Date.now() - Date.parse(manifest.createdAt);
  if (manifest.project !== BRAWLOOP_COMPACTION_PROJECT || !(age >= 0 && age < 90 * 60_000) ||
      manifest.restored?.sha256 !== manifest.sha256 || !/^[a-f0-9]{64}$/.test(manifest.sha256) ||
      !(manifest.restored?.logs > 0 && manifest.restored.participants > 0) ||
      manifest.archive !== "battle-tables.dump") {
    throw new Error("A recent, locally restored battle archive for this project is required.");
  }
  const hash = createHash("sha256");
  for await (const bytes of createReadStream(path.join(path.dirname(manifestPath), manifest.archive))) hash.update(bytes);
  if (hash.digest("hex") !== manifest.sha256) throw new Error("Battle archive checksum mismatch.");
}

async function deploymentReady() {
  if (!/^[a-f0-9]{40}$/.test(BRAWLOOP_COMPACTION_DEPLOYMENT_SHA ?? "")) {
    throw new Error("Set the deployed SHA of the compatible production build.");
  }
  const response = await fetch("https://www.brawl-o1.site/api/health", {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok || !/netlify/i.test(response.headers.get("server") ?? "") ||
      response.headers.get("x-deployment-sha") !== BRAWLOOP_COMPACTION_DEPLOYMENT_SHA ||
      (await response.json()).checks?.database?.ok !== true) {
    throw new Error("Compatible Netlify build or database health check could not be verified.");
  }
}

async function measure(client) {
  const { rows: [metrics] } = await client.query(`
    SELECT current_setting('server_version_num')::integer AS version,
      pg_database_size(current_database())::bigint AS database_bytes,
      (SELECT sum(pg_database_size(datname)) FROM pg_database WHERE datallowconn) AS connected_database_bytes,
      (SELECT sum(size) FROM pg_ls_waldir()) AS wal_bytes,
      (SELECT count(*)::int FROM pg_replication_slots) AS replication_slots,
      (SELECT count(*)::int FROM pg_stat_replication) AS replication_connections,
      pg_total_relation_size('public.battle_logs') AS log_bytes,
      pg_total_relation_size('public.battle_team_participants') AS participant_bytes
  `);
  return { ...metrics, storage: await inspectBattleRows(client) };
}

async function run() {
  if (phase !== "check" && !plan) throw new Error("Specify check, drop-duplicate-json, reclaim-json-space, or normalize-identities.");
  const url = new URL(BRAWLOOP_COMPACTION_DATABASE_URL ?? "");
  const project = BRAWLOOP_COMPACTION_PROJECT;
  const owner = decodeURIComponent(url.username);
  if (!/^[a-z0-9]{20}$/.test(project ?? "") || !url.password || url.pathname !== "/postgres" ||
      (url.port || "5432") !== "5432" ||
      !((url.hostname === `db.${project}.supabase.co` && owner === "postgres") ||
        (url.hostname.endsWith(".pooler.supabase.com") && owner === `postgres.${project}`))) {
    throw new Error("Expected the selected Supabase project's PostgreSQL owner and session port.");
  }
  url.search = "";
  if (plan) {
    const requiredFree = phase === "normalize-identities" ? 750_000_000 : 500_000_000;
    const freeBytes = Number(BRAWLOOP_COMPACTION_FREE_BYTES);
    if (!Number.isSafeInteger(freeBytes) || freeBytes < requiredFree) {
      throw new Error("Insufficient verified physical disk headroom for this phase.");
    }
    await verifyBackup();
    await deploymentReady();
  }
  const client = new pg.Client({
    connectionString: url.href, ssl: { ca: await readFile(BRAWLOOP_COMPACTION_CA_FILE, "utf8"), rejectUnauthorized: true },
    application_name: "brawloop_staged_compaction", connectionTimeoutMillis: 15_000,
    statement_timeout: 130_000,
  });
  await client.connect();
  try {
    const stream = client.connection.stream;
    if (!stream.encrypted || !stream.authorized) throw new Error("Supabase client TLS was not verified.");
    const before = await measure(client);
    console.log(JSON.stringify({ phase, before }));
    if (!plan) return;
    if (before.version < 170000 || before.version >= 180000 || before.replication_slots ||
        before.replication_connections || Number(before.wal_bytes) > 256_000_000 || before.storage.layout !== plan.input) {
      throw new Error("Database version, replication, WAL footprint, or data layout differs from the rehearsed conditions.");
    }
    if (plan.sql) {
      const sql = await readFile(new URL(plan.sql, import.meta.url), "utf8");
      await client.query("BEGIN");
      try {
        await client.query("SELECT set_config('brawloop.compaction_phase', $1, true)", [phase]);
        await client.query(sql);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    } else {
      await client.query("SET lock_timeout = '4s'");
      await client.query("VACUUM (FULL, ANALYZE) public.battle_logs");
    }
    const after = await measure(client);
    console.log(JSON.stringify({ phase, after }));
    if (after.storage.layout !== plan.output || after.storage.counts.total < before.storage.counts.total ||
        after.storage.participants < before.storage.participants) {
      throw new Error("Post-phase storage verification failed. Stop before any further phase.");
    }
  } finally {
    await client.end();
  }
}

run().catch(error => {
  console.error(`Compaction stopped${error.code ? ` (${error.code})` : ""}: ${error.message}`);
  process.exitCode = 1;
});
