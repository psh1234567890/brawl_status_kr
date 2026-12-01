import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import pg from "pg";
import { inspectBattleRows, inspectBattleIndexes } from "../battle-storage-inspect.mjs";

// Synthetic records only; no real connection configuration is loaded.
const dir = await mkdtemp(path.join(os.tmpdir(), "brawl-backup-contract-"));
const container = "brawl-backup-contract-" + Date.now();
const image = "postgres:17-alpine";
let started = false;
let client;
function run(args, label, options = {}) {
  const r = spawnSync("docker", args, { encoding: "utf8", windowsHide: true, timeout: 120000, ...options });
  if (r.status !== 0) throw new Error(label + " failed: " + (r.stderr || "").slice(0, 1200));
  return r.stdout.trim();
}
async function wait() {
  for (let i = 0; i < 45; i++) {
    const r = spawnSync("docker", ["exec", container, "pg_isready", "-U", "postgres"], { windowsHide: true });
    if (r.status === 0) return;
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error("Local test database not ready");
}
try {
  run(["run", "--rm", "-d", "--name", container, "-p", "127.0.0.1::5432", "-e", "POSTGRES_HOST_AUTH_METHOD=trust", "-v", dir + ":/backup", image], "start disposable source");
  started = true;
  await wait();
  run(["exec", container, "createdb", "-U", "postgres", "brawl_backup_contract_test"], "create test database");
  const port = run(["port", container, "5432/tcp"], "local port").match(/^127\.0\.0\.1:(\d+)$/)?.[1];
  if (!port) throw new Error("Unexpected local port");
  client = new pg.Client({ connectionString: "postgresql://postgres@127.0.0.1:" + port + "/brawl_backup_contract_test" });
  await client.connect();
  await client.query(`
    CREATE TABLE public.battle_logs (
      id serial PRIMARY KEY, battle_fingerprint text, battle_timestamp timestamptz,
      battle_detail text NOT NULL, battle_detail_json jsonb
    );
    CREATE TABLE public.battle_team_participants (id serial PRIMARY KEY, battle_fingerprint text NOT NULL);
    ALTER TABLE public.battle_logs ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.battle_team_participants ENABLE ROW LEVEL SECURITY;
    CREATE ROLE brawl_netlify_writer NOLOGIN;
    CREATE POLICY test_writer_read ON public.battle_logs FOR SELECT TO brawl_netlify_writer USING (true);
    INSERT INTO public.battle_logs(battle_fingerprint,battle_timestamp,battle_detail,battle_detail_json)
      VALUES ('fixture|one',now(),'{"ok":true}','{"ok":true}'),('fixture|two',now(),'{"ok":false}','{"ok":false}');
    INSERT INTO public.battle_team_participants(battle_fingerprint) VALUES ('fixture|one'),('fixture|one'),('fixture|two');
  `);
  for (const layout of ["legacy", "compact-v1"]) {
    if (layout === "compact-v1") {
      await client.query(`
        CREATE TABLE public.battle_identities (id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, fingerprint text NOT NULL UNIQUE);
        ALTER TABLE public.battle_identities ENABLE ROW LEVEL SECURITY;
        INSERT INTO public.battle_identities(fingerprint) VALUES ('fixture|one'),('fixture|two');
        ALTER TABLE public.battle_logs ADD COLUMN battle_id integer REFERENCES public.battle_identities(id);
        ALTER TABLE public.battle_team_participants ADD COLUMN battle_id integer REFERENCES public.battle_identities(id);
        UPDATE public.battle_logs l SET battle_id=i.id FROM public.battle_identities i WHERE i.fingerprint=l.battle_fingerprint;
        UPDATE public.battle_team_participants p SET battle_id=i.id FROM public.battle_identities i WHERE i.fingerprint=p.battle_fingerprint;
        ALTER TABLE public.battle_logs ALTER COLUMN battle_id SET NOT NULL, DROP COLUMN battle_fingerprint, DROP COLUMN battle_detail;
        ALTER TABLE public.battle_team_participants ALTER COLUMN battle_id SET NOT NULL, DROP COLUMN battle_fingerprint;
      `);
    }
    const info = await inspectBattleRows(client);
    const indexes = await inspectBattleIndexes(client);
    if (info.layout !== layout || info.counts.total !== 2 || info.participants !== 3) throw new Error("Fixture counts invalid");
    const archive = layout + ".dump";
    run(["exec", container, "pg_dump", "-U", "postgres", "-d", "brawl_backup_contract_test", "--format=custom", "--schema=public", "--file=/backup/" + archive], "fixture dump");
    const archivePath = path.join(dir, archive);
    const hash = createHash("sha256").update(await readFile(archivePath)).digest("hex");
    await writeFile(archivePath + ".json", JSON.stringify({ archive, sha256: hash, serverMajor:17, battleLayout:layout,
      battleLogs:info.counts, battleParticipants:info.participants, battleIdentities:info.identities, battleIndexes:indexes,
      requiredIndexes:indexes.filter(i=>i.startsWith("battle_logs.")).map(i=>i.split(".")[1]),
      rls:{relrowsecurity:true,relforcerowsecurity:false}, account:null }));
    const r = spawnSync(process.execPath, ["scripts/restore-db-test.mjs", "--backup", archivePath], { encoding:"utf8", timeout:120000, windowsHide:true });
    if (r.status !== 0) throw new Error("Restore contract failed for " + layout + ": " + (r.stderr || "").slice(0, 1500));
    console.log(layout + ": verified archive restored, counts/indexes/RLS matched");
    // Corrupt one byte; verify that the restore refuses before Docker startup.
    const original = await readFile(archivePath);
    const changed = Buffer.from(original); changed[changed.length-1] ^= 1;
    await writeFile(archivePath, changed);
    const rejected = spawnSync(process.execPath, ["scripts/restore-db-test.mjs", "--backup", archivePath], { encoding:"utf8", timeout:30000, windowsHide:true });
    if (rejected.status === 0 || !rejected.stderr.includes("SHA-256 mismatch")) throw new Error("Corrupt archive was not rejected");
    console.log(layout + ": corrupt archive rejected");
  }
} finally {
  if (client) await client.end().catch(()=>{});
  if (started) spawnSync("docker", ["rm", "-f", container], { windowsHide:true });
  await rm(dir,{recursive:true,force:true});
}
