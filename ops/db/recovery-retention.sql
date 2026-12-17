-- Optional pg_cron commands for review. Run as the approved existing job owner.
-- Keep successful runs for 14 days and failed runs for 30 days. Keep live and
-- unclassified records. Scope this candidate to repository-owned jobs.
SELECT cron.schedule('brawl-job-history-expire-daily', '51 2 * * *', $job$
  DELETE FROM cron.job_run_details
  WHERE jobid IN (
    SELECT jobid FROM cron.job
    WHERE jobname IN (
      'brawl-collection-snapshot-refresh', 'brawl-meta-snapshot-refresh',
      'brawl-meta-quality-snapshot-refresh', 'brawl-job-history-expire-daily',
      'brawl-db-expiry-daily', 'brawl-search-tag-expire-hourly',
      'brawl-consented-search-details-expire-hourly', 'brawl-competitive-expire-rounds',
      'brawl-usage-hourly-expire-daily', 'brawl-api-performance-expire-daily'
    )
  ) AND (
    (status = 'succeeded' AND end_time < now() - interval '14 days')
    OR (status = 'failed' AND end_time < now() - interval '30 days')
  )
$job$);

-- Row deletion is idempotent. Netlify's existing maintenance remains responsible
-- for the object store and its queue. Review privileges before scheduling.
SELECT cron.schedule('brawl-db-expiry-daily', '51 3 * * *', $job$
  BEGIN;
  SET LOCAL lock_timeout = '3s';
  DELETE FROM public.auth_sessions WHERE expires_at <= now();
  DELETE FROM public.auth_verifications WHERE expires_at <= now();
  DELETE FROM public.account_sync_receipts WHERE expires_at <= now();
  DELETE FROM public.account_rate_limits WHERE expires_at <= now();
  DELETE FROM public.account_deletion_tombstones WHERE expires_at <= now();
  DELETE FROM account_safety.deletion_ledger WHERE expires_at <= now();
  COMMIT;
$job$);
