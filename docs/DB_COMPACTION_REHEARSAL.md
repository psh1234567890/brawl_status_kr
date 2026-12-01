# Battle storage compaction rehearsal (2026-12-01)

Status: isolated PostgreSQL 17 rehearsal only. Production remains on the legacy
layout. Do not run the SQL from a deployment or against a live database.

## Evidence
- Source backup: the two battle tables, 52,836,359 bytes, SHA-256 verified.
- 122,466 battle log rows and 516,916 participant rows restored.
- All legacy raw JSON parsed successfully and equaled JSONB; no null fingerprints.
- Compact schema: 311,304,192 bytes across battle logs, participants, identities.
- Logical row digests and five statistics query results agreed (fixed time window
  and deterministic tie ordering). Both existing meta snapshots refreshed.
- Actual restricted writer inserted a fixture through the app, ignored friendly
  battles, deduplicated concurrent writes, and rolled back an invalid participant
  batch atomically. The reverse migration preserved the newly inserted records.
- The original archive preserves exact text bytes; rollback reconstructs
  semantically equivalent JSON text from JSONB, not original whitespace/key order.

## Layout
Legacy remains the default. The optional server-only compact-v1 mode changes
writes and key-based statistics, not existing public API response fields.
The full original fingerprint is stored once in a unique identity dictionary;
integer foreign keys link both battle tables. No lossy hash is used as an ID.
Both the upgrade and reverse SQL require an isolated *_test database over a
Unix socket. They must not be used as a production migration.

## Required production gate
1. Rehearse using a fresh backup; validate a complete restore including exact
   privileges, dependencies and snapshot refresh jobs. Preserve all existing
   application data and account deletion safeguards.
2. Verify actual disk headroom including WAL, indexes and rewrite peaks. The
   free-plan database quota and physical disk capacity are different metrics.
3. Adapt the existing backup, restore and db-check scripts to compact layout;
   validate ongoing backups and restore on the new schema. The legacy migration
   script now fails closed when the identity table exists.
4. Prepare and test a dedicated maintenance-window migration, including locking,
   ingestion pause, old function instances, deployment synchronization, timeouts,
   exact catalog dependencies, rollback and restore procedures. Do not use the
   local-only scripts unchanged. Verify both old and new read/write roles.
5. Compare production query performance, data totals, API responses and snapshot
   freshness. Keep the previous deployment and verified recovery artifacts.
6. Review new storage growth and establish retention and monitoring separately;
   do not delete history merely to meet the quota.

No live DDL, data deletion, environment changes, or production deployment were
performed in this rehearsal. Approximate full DB size after compaction:
340 MB, based on clone measurements plus other existing database relations.
Actual production size is not yet verified.

## Production-readiness checkpoint

- 2026-12-01: actual production physical disk 2 GB, 52% used before index removal; dashboard WAL 128 MB. Do not infer rewrite peak capacity solely from database quota.
- The unused nonunique JSONB GIN index was removed with DROP INDEX CONCURRENTLY after verified TLS, backup checksum, dependency and last-use checks. Production DB measured 751,438,995 -> 669,994,131 bytes. No data rows were deleted. Health, meta, events, status, counters and teams returned HTTP 200.
- Backup inspection and restore understand both layouts. SHA-256, row counts, participant/identity counts, index and RLS validation were exercised on disposable synthetic archives; corrupted archives were rejected. Existing account deletion protections remain in place. Full production backup/restore race and account handling still require review before cutover.
- Production code now detects committed battle layout inside a transaction with table locks; automatic layout detection, compact writes, and reverse migration passed the four integration tests using the restored production schema and synthetic rows. Previous full-data rehearsal covered logical checksums and query parity.
- Full normalization remains unexecuted in production. Gate: compatible production release verified, fresh backup, production-specific migration and disk/WAL peak rehearsal, coordinated cutover and post-cutover checks. Rehearsal SQL remains intentionally local-only.

## Staged cutover on PostgreSQL 17

The compatibility release supports the existing layout, the intermediate
`legacy-jsonb` layout, and `compact-v1`. Production uses `auto` so each
request reads the committed layout under the same locks it uses to query or
write. Both battle tables keep their relation identities, sequences, and row
and table privileges. The exact original text JSON is retained in the
pre-cutover archive.

The restored December 2 battle archive contained 122,789 battle records and
518,434 participant records. The same PostgreSQL server configuration was
used for all stages. The duplicate JSON removal and log-table rewrite peaked
at 1,192,148,992 bytes of PGDATA, up 191,578,112 bytes. The direct type rewrite
for fingerprint normalization peaked at 1,216,901,120 bytes, up 419,323,904
bytes from its phase baseline. The compact battle relations totaled
306,593,792 bytes. The peaks are from the isolated container, including its
WAL directory. Production disk usage is measured separately.

### Production sequence

1. Publish and pin the compatible Netlify production release. Check its SHA
   on the public health endpoint, confirm auto layout selection, and leave
   time for request instances of the previous release to drain.
2. Create and restore a fresh archive of both battle tables. Keep the dump,
   SHA-256 manifest, and analytics schema outside the repository. Record
   the project ref in the manifest and the restore checksum and row counts
   under `restored.sha256`, `restored.logs`, and `restored.participants`.
3. Run `node scripts/db-compaction/run-staged-cutover.mjs check` over the
   verified TLS session connection. The operator reads
   `BRAWLOOP_COMPACTION_DATABASE_URL`, `BRAWLOOP_COMPACTION_PROJECT`, and
   `BRAWLOOP_COMPACTION_CA_FILE` from the environment. For writes, set
   `BRAWLOOP_COMPACTION_DEPLOYMENT_SHA` to the verified production SHA and
   `BRAWLOOP_COMPACTION_FREE_BYTES` to freshly measured free physical disk
   space.
4. In a low-traffic window, run the operator with `drop-duplicate-json` and
   the absolute backup manifest path. Confirm reads and normal collection
   after the intermediate layout commits. Run `reclaim-json-space` to
   rewrite only battle logs. Recheck the public APIs, free space, and WAL.
5. Run `normalize-identities` with the verified manifest. This phase
   rewrites the battle tables directly and compares all logical rows before
   commit. All three snapshots must refresh and remain populated. Check
   database bytes, indexes, orphan count, access, and real collection after
   commit. Archive and restore the compact layout with all three tables.

An error during either transactional schema phase aborts that phase. A
failed physical rewrite leaves the compatible intermediate layout in place.
Keep serving from the compatible release while diagnosing or retrying.
Restore archives only into an isolated database first. If recovery is
needed after a committed cutover, take and verify a new archive of the
current layout so that newly collected records are available for recovery.

Record database bytes, physical disk and WAL separately. Track the seven-day
increase in the battle relations and the full database. At 400,000,000 bytes,
review the growth trend and recovery capacity. At 450,000,000 bytes, prepare
capacity remediation ahead of the free-plan quota. Keep the account backup
and deletion record policy in the account backup workflow.
