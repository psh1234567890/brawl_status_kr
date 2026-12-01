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
