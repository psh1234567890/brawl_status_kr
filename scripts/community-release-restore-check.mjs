// Local drill ONLY. Start with the previous release's prepare-netlify-writer-app-test.mjs
// in an empty disposable cluster. Use a trusted, isolated checkout of f777e39.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import pg from "pg";
import { getAccountMigrationChecksums } from "./account-migration-checksum.mjs";
import { decryptAccountArtifact } from "./account-artifact.mjs";
import { applyDeletionManifest, verifyDeletionManifest } from "./account-deletion-manifest.mjs";
import { verifyCommunityWriter } from "./netlify-writer-preflight.mjs";
import { ACCOUNT_SNAPSHOT_TABLES } from "./account-snapshot-config.mjs";

const prior = process.env.COMMUNITY_PREVIOUS_ROOT;
assert.ok(process.env.CI === "1" && path.isAbsolute(prior) && prior !== process.cwd());
const admin = new URL(process.env.NETLIFY_WRITER_TEST_ADMIN_URL);
const writer = new URL(process.env.DATABASE_URL);
for (const url of [admin, writer]) {
  assert.equal(url.protocol, "postgresql:");
  assert.equal(url.host, "127.0.0.1:5432");
  assert.equal(url.pathname, "/brawloop_writer_app_test");
  assert.ok(!url.search && !url.hash);
}
assert.equal(admin.username, "postgres");
assert.equal(writer.username, "brawl_netlify_writer");
assert.equal(writer.password, "ci-only-writer-app-password");
const src = new pg.Client({ connectionString: admin.href });
const app = new pg.Client({ connectionString: writer.href });
const fixture = async db => (await db.query(`SELECT u.id,u.email,a.alias,p.title,p.body,c.body AS reply,
  i.object_path,i.byte_size FROM auth_users u JOIN community_profiles a ON a.user_id=u.id
  JOIN community_posts p ON p.author_id=u.id JOIN community_comments c ON c.post_id=p.id
  JOIN community_images i ON i.post_id=p.id JOIN community_image_objects o ON o.object_path=i.object_path`)).rows;
const inventory = async () => {
  const sql = await readFile(new URL("./community-release-inventory.sql",import.meta.url),"utf8");
  await src.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    await src.query("SET LOCAL row_security=off; SET LOCAL lock_timeout='2s'; SET LOCAL statement_timeout='60s'");
    return (await src.query(sql)).rows[0];
  } finally { await src.query("ROLLBACK"); }
};
const temp = await mkdtemp(path.join(os.tmpdir(), "brawloop-upgrade-"));
const key = randomBytes(32).toString("hex");
const secret = randomBytes(32).toString("hex");
const context = {target:"test", projectRef:"isolated-test"};
const env = {
  ...process.env, GITHUB_OUTPUT:"", ACCOUNT_SNAPSHOT_ENABLED:"1", ACCOUNT_SNAPSHOT_TARGET:"test",
  ACCOUNT_SNAPSHOT_PROJECT_REF:context.projectRef, ACCOUNT_SNAPSHOT_DATABASE_URL:admin.href,
  ACCOUNT_SNAPSHOT_OUTPUT_DIR:temp, ACCOUNT_BACKUP_RETENTION_POLICY_VERSION:"drill-v1",
  ACCOUNT_BACKUP_RETENTION_DAYS:"7", ACCOUNT_DELETION_MANIFEST_RETENTION_DAYS:"14",
  ACCOUNT_DELETION_MANIFEST_SECRET:secret, ACCOUNT_BACKUP_ENCRYPTION_KEY:key,
  ACCOUNT_MIGRATION_ALLOW_REMOTE:"0", ACCOUNT_PG_TOOLS_DOCKER:"0",
};
function run(cwd, script, args, variables=env) {
  execFileSync(process.execPath, ["scripts/"+script+".mjs", ...args],
    {cwd, env:variables, stdio:"pipe", timeout:90000, windowsHide:true});
}
const migrate = url => run(process.cwd(),"migrate-accounts",[],{...env,ACCOUNT_MIGRATION_DATABASE_URL:url.href});
const restoreName = "release_" + randomBytes(12).toString("hex") + "_test";
const destination = new URL(admin);
destination.pathname = "/" + restoreName;
const restored = new pg.Client({ connectionString: destination.href });
let created = false;
try {
  await src.connect();
  await app.connect();
  assert.equal((await src.query(`SELECT 1 WHERE NOT EXISTS (SELECT FROM auth_users)
    AND NOT EXISTS (SELECT FROM account_schema_migrations)
    AND NOT EXISTS (SELECT FROM battle_logs)
    AND to_regclass('public.community_blocks') IS NULL
    AND to_regprocedure('cron.schedule(text,text,text)') IS NOT NULL`)).rowCount,1);
  // The writer fixture runs raw SQL without a migration ledger. Reconstruct only
  // the account versions applied by that fixture, from the same archived files.
  const oldFiles = (await readdir(path.join(prior,"drizzle"))).filter(f => /^00(03|04|05|16|17|20|21|22)_.*\.sql$/.test(f));
  assert.equal(oldFiles.length,8);
  for (const file of oldFiles) {
    const sql = await readFile(path.join(prior,"drizzle",file),"utf8");
    await src.query("INSERT INTO account_schema_migrations(version,checksum) VALUES ($1,$2)",
      [file.slice(0,-4),getAccountMigrationChecksums(sql).checksum]);
  }
  await src.query(`INSERT INTO auth_users(name,email) VALUES ('Fixture','release@example.invalid');
    INSERT INTO auth_sessions(user_id,token,expires_at) SELECT id,gen_random_uuid()::text,now()+interval '1 hour' FROM auth_users;
    INSERT INTO auth_verifications(identifier,value,expires_at) VALUES ('fixture','fixture',now()+interval '1 hour');
    INSERT INTO community_profiles(user_id,alias,rules_version) SELECT id,'Loop-ACD001ABCDEF','community-v3' FROM auth_users;
    INSERT INTO community_posts(id,author_id,locale,title,body,evidence_urls,status)
      SELECT gen_random_uuid(),id,'ko','기존 게시글','이전 버전에서 작성한 글과 댓글을 보존하는 테스트입니다.','[]','published' FROM auth_users;
    INSERT INTO community_comments(id,post_id,author_id,kind,body,status)
      SELECT gen_random_uuid(),id,author_id,'opinion','기존 댓글','published' FROM community_posts;
    INSERT INTO community_image_objects(object_path) SELECT 'community/'||id||'.webp' FROM community_posts;
    INSERT INTO community_images(id,owner_id,object_path,ready,width,height,byte_size,post_id)
      SELECT id,author_id,'community/'||id||'.webp',true,64,64,128,id FROM community_posts;
    INSERT INTO battle_logs(player_tag,battle_time,mode,map,brawler_name,result,battle_detail)
      VALUES ('PPPPPP','20261201T000000.000Z','gemGrab','fixture','Shelly','victory','{}');`);
  const deleted = randomUUID();
  await src.query("INSERT INTO auth_users(id,name,email) VALUES ($1,'Deleted','deleted@example.invalid')",[deleted]);
  const before = await fixture(app);
  assert.equal(before.length,1);
  const battles = (await src.query("SELECT * FROM battle_logs")).rows;
  assert.equal(battles.length,1);
  run(prior,"snapshot-accounts",["backup"]);
  const files = await readdir(temp);
  const archive = files.find(f=>f.endsWith(".dump.enc"));
  assert.ok(archive);
  await src.query("DELETE FROM auth_users WHERE id=$1",[deleted]);
  await src.query("INSERT INTO account_safety.deletion_ledger(user_id,expires_at,policy_version) VALUES ($1,now()+interval '14 days','drill-v1')",[deleted]);
  run(prior,"snapshot-accounts",["manifest"]);
  const newest = (await readdir(temp)).find(f=>f.endsWith(".json.enc")&&!files.includes(f));
  const dump = path.join(temp,"restore.dump");
  const records = path.join(temp,"manifest.json");
  await decryptAccountArtifact(path.join(temp,archive),dump,key,{...context,kind:"backup"});
  await decryptAccountArtifact(path.join(temp,newest),records,key,{...context,kind:"manifest"});
  const manifest = verifyDeletionManifest(JSON.parse(await readFile(records,"utf8")),secret);
  await src.query("CREATE DATABASE "+restoreName);
  created = true;
  execFileSync(process.env.ACCOUNT_PG_RESTORE_BINARY || "pg_restore",
    ["--no-password","--no-owner","--no-privileges","--exit-on-error","--single-transaction","--dbname="+restoreName,dump],
    {env:{PGHOST:admin.hostname,PGPORT:admin.port,PGUSER:"postgres",PGPASSWORD:decodeURIComponent(admin.password),
      PGSSLMODE:"disable",PATH:process.env.PATH,SystemRoot:process.env.SystemRoot},stdio:"pipe",timeout:90000,windowsHide:true});
  await restored.connect();
  const tables = async () => (await restored.query("SELECT tablename FROM pg_tables WHERE schemaname='public'")).rows.map(r=>r.tablename).sort();
  assert.equal((await tables()).length,18);
  assert.ok(!(await tables()).includes("battle_logs"));
  assert.equal((await restored.query("SELECT FROM auth_users")).rowCount,2);
  assert.deepEqual(await fixture(restored),before);
  console.log("Encrypted 0022 archive restored: 18 tables, two users, legacy post, comment and photo metadata");
  migrate(destination);
  await applyDeletionManifest(restored,manifest,secret,new Date(),{revokeRestoredAuthentication:true});
  assert.deepEqual(await tables(),[...ACCOUNT_SNAPSHOT_TABLES].sort());
  assert.equal((await restored.query("SELECT FROM auth_users")).rowCount,1);
  assert.equal((await restored.query("SELECT FROM auth_users WHERE id=$1",[deleted])).rowCount,0);
  for (const table of ["auth_sessions","auth_verifications"]) assert.equal((await restored.query("SELECT FROM "+table)).rowCount,0);
  assert.deepEqual(await fixture(restored),before);
  console.log("0029 restore: 24 tables; later deletion, session and verification revocation passed");
  await assert.rejects(verifyCommunityWriter(app),{code:"42703"});
  const counts = await inventory();
  assert.equal(counts.missing_metadata,'0');
  migrate(admin);
  await assert.rejects(verifyCommunityWriter(app),/contract mismatch/);
  for (const name of ["community-member-writer","community-participation-writer"]) {
    await src.query(await readFile(new URL("./"+name+".sql",import.meta.url),"utf8"));
  }
  await src.query("BEGIN;\n"+await readFile(new URL("../drizzle/20261227000000_automated_usage.sql",import.meta.url),"utf8")+"\nCOMMIT;");
  await verifyCommunityWriter(app);
  assert.deepEqual(await fixture(app),before);
  assert.deepEqual(await inventory(),counts);
  console.log("Pre/post comparison passed:",Object.keys(counts).length,"aggregate checks");
  assert.deepEqual((await src.query("SELECT * FROM battle_logs")).rows,battles);
  run(process.cwd(),"snapshot-accounts",["backup"]);
  assert.equal((await readdir(temp)).filter(f=>f.endsWith(".dump.enc")).length,2);
  console.log("Original writer upgraded; battle row preserved; analytics migration and new encrypted snapshot passed");
} finally {
  await app.end();
  await restored.end();
  if (created) await src.query("DROP DATABASE "+restoreName);
  await src.end();
  if (path.dirname(temp) !== path.resolve(os.tmpdir()) || !path.basename(temp).startsWith("brawloop-upgrade-")) {
    throw new Error("Unexpected fixture directory");
  }
  await rm(temp,{recursive:true,force:true});
}
