// Standalone only. Requires a fresh disposable local cluster with role creation rights.
// The test keeps the upgraded fixture database, but rolls back all role and policy changes.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { getAccountMigrationChecksums } from "./account-migration-checksum.mjs";
import { verifyCommunityWriter } from "./netlify-writer-preflight.mjs";

const url = new URL(process.env.COMMUNITY_RELEASE_TEST_URL);
assert.ok(["postgres:", "postgresql:"].includes(url.protocol) && url.hostname === "127.0.0.1"
  && /^\/brawl_release_[a-f0-9]+_test$/.test(url.pathname) && !url.search && !url.hash);
const client = new pg.Client({ connectionString: url.href });
const query = sql => client.query(sql);
const read = path => readFile(new URL(path, import.meta.url), "utf8");
const snapshot = async () => (await query(`SELECT u.id,u.name,u.email,a.alias,p.id AS post,p.title,p.body,
  c.id AS comment,c.body AS reply,i.object_path,i.ready,i.width,i.height,i.byte_size
  FROM auth_users u JOIN community_profiles a ON a.user_id=u.id JOIN community_posts p ON p.author_id=u.id
  JOIN community_comments c ON c.post_id=p.id AND c.author_id=u.id
  JOIN community_images i ON i.post_id=p.id AND i.owner_id=u.id
  JOIN community_image_objects o ON o.object_path=i.object_path`)).rows;
await client.connect();
try {
  const state = (await query(`SELECT current_database() AS db,
    EXISTS(SELECT FROM pg_tables WHERE schemaname='public') AS populated,
    EXISTS(SELECT FROM pg_roles WHERE rolname='brawl_netlify_writer') AS writer`)).rows[0];
  assert.deepEqual(state, {db: url.pathname.slice(1), populated:false, writer:false});
  for (const version of [
    "0003_account_mvp", "0004_account_pb_ruleset_v1", "0005_account_deletion_safety_ledger",
    "0016_comparison_game_personal_best_slots", "0017_verified_comparison_rankings",
    "0020_community_posts_comments", "0021_community_photo_evidence", "0022_community_instant_publish",
  ]) {
    const { canonicalSql, checksum } = getAccountMigrationChecksums(await read("../drizzle/" + version + ".sql"));
    await query(canonicalSql);
    await client.query("INSERT INTO account_schema_migrations(version,checksum) VALUES($1,$2)", [version, checksum]);
  }
  await query(`
    INSERT INTO auth_users(name,email) VALUES ('Fixture','release@example.invalid');
    INSERT INTO community_profiles(user_id,alias,rules_version) SELECT id,'Loop-ACD001ABCDEF','v1' FROM auth_users;
    INSERT INTO community_posts(id,author_id,locale,title,body,evidence_urls,status)
      SELECT gen_random_uuid(),id,'ko','이전 게시글','기존 커뮤니티 데이터 보존 확인용 테스트 게시글입니다.','[]','published' FROM auth_users;
    INSERT INTO community_comments(id,post_id,author_id,kind,body,status)
      SELECT gen_random_uuid(),id,author_id,'opinion','기존 댓글','published' FROM community_posts;
    INSERT INTO community_image_objects(object_path) SELECT 'community/'||id||'.webp' FROM community_posts;
    INSERT INTO community_images(id,owner_id,object_path,ready,width,height,byte_size,post_id)
      SELECT id,author_id,'community/'||id||'.webp',true,64,64,128,id FROM community_posts;`);
  const before = await snapshot();
  assert.equal(before.length,1);
  await assert.rejects(verifyCommunityWriter(client), {code:"42703"});
  console.log("0022 rejected: missing column (42703)");
  for (let i=0; i<2; i++) {
    execFileSync(process.execPath,[fileURLToPath(new URL("./migrate-accounts.mjs",import.meta.url))], {
      env:{ ...process.env, ACCOUNT_MIGRATION_DATABASE_URL:url.href, ACCOUNT_MIGRATION_ALLOW_REMOTE:"0" },
    });
    assert.deepEqual(await snapshot(),before);
    assert.equal((await query("SELECT version FROM account_schema_migrations")).rowCount,15);
  }
  console.log("0023–0029 upgrade and replay preserved fixture fields");
  await query("BEGIN");
  try {
    await query(`CREATE ROLE brawl_netlify_writer NOLOGIN NOINHERIT;
      GRANT SELECT ON community_posts,community_comments,community_profiles,community_images TO brawl_netlify_writer;
      GRANT INSERT ON community_posts,community_moderation_log TO brawl_netlify_writer;
      CREATE POLICY netlify_writer_insert ON community_posts FOR INSERT TO brawl_netlify_writer WITH CHECK (true);
      SET LOCAL ROLE brawl_netlify_writer;`);
    for (const file of ["community-member-writer.sql","community-participation-writer.sql"]) {
      await assert.rejects(verifyCommunityWriter(client), /contract mismatch/);
      await query("RESET ROLE");
      await query((await read("./"+file)).replace(/^BEGIN;\s*$/m,"").replace(/^COMMIT;\s*$/m,""));
      await query("SET LOCAL ROLE brawl_netlify_writer");
    }
    await verifyCommunityWriter(client);
    await client.query("INSERT INTO community_post_actions(post_id,user_id,action) VALUES($1,$2,'bookmark')",
      [before[0].post,before[0].id]);
    assert.equal((await query("SELECT FROM community_post_actions")).rowCount,1);
    assert.equal((await query("DELETE FROM community_post_actions")).rowCount,1);
    await query("RESET ROLE; DROP POLICY netlify_writer_insert ON community_ballots; SET LOCAL ROLE brawl_netlify_writer");
    await assert.rejects(verifyCommunityWriter(client), /contract mismatch/);
  } finally { await query("ROLLBACK"); }
  assert.equal((await query("SELECT FROM pg_roles WHERE rolname='brawl_netlify_writer'")).rowCount,0);
  console.log("Restricted role, missing grants/policy, bookmark and rollback checks passed");
} finally { await client.end(); }
