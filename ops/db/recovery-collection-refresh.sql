-- Optional operational change. Run only after rehearsing and approving separately.
BEGIN;
SET LOCAL lock_timeout = '3s';

CREATE TABLE analytics_private.collection_refresh_state (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  revision bigint NOT NULL DEFAULT 0,
  applied_revision bigint NOT NULL DEFAULT -1
);
INSERT INTO analytics_private.collection_refresh_state DEFAULT VALUES;
REVOKE ALL ON analytics_private.collection_refresh_state FROM PUBLIC, anon, authenticated;

CREATE FUNCTION analytics_private.mark_collection_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP <> 'TRUNCATE' THEN
    IF NOT EXISTS (SELECT FROM changed_battles) THEN RETURN NULL; END IF;
  END IF;
  UPDATE analytics_private.collection_refresh_state SET revision = revision + 1;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION analytics_private.mark_collection_changed() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER collection_battles_inserted AFTER INSERT ON public.battle_logs
  REFERENCING NEW TABLE AS changed_battles FOR EACH STATEMENT
  EXECUTE FUNCTION analytics_private.mark_collection_changed();
CREATE TRIGGER collection_battles_updated AFTER UPDATE ON public.battle_logs
  REFERENCING NEW TABLE AS changed_battles FOR EACH STATEMENT
  EXECUTE FUNCTION analytics_private.mark_collection_changed();
CREATE TRIGGER collection_battles_deleted AFTER DELETE ON public.battle_logs
  REFERENCING OLD TABLE AS changed_battles FOR EACH STATEMENT
  EXECUTE FUNCTION analytics_private.mark_collection_changed();
CREATE TRIGGER collection_battles_truncated AFTER TRUNCATE ON public.battle_logs
  FOR EACH STATEMENT EXECUTE FUNCTION analytics_private.mark_collection_changed();

CREATE FUNCTION analytics_private.refresh_collection_if_needed() RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  observed_revision bigint;
  applied bigint;
BEGIN
  IF NOT pg_try_advisory_xact_lock(827912, 1) THEN RETURN false; END IF;
  SELECT revision, applied_revision INTO STRICT observed_revision, applied
  FROM analytics_private.collection_refresh_state WHERE singleton;

  -- Preserve the current 45-minute read deadline and genuine refresh timestamp.
  -- Run at least every ~30 minutes with the existing 15-minute schedule.
  IF observed_revision = applied AND EXISTS (
    SELECT FROM analytics_private.collection_status_snapshot
    WHERE snapshot_id = 1 AND refreshed_at > now() - interval '25 minutes'
  ) THEN RETURN false; END IF;

  REFRESH MATERIALIZED VIEW CONCURRENTLY analytics_private.collection_status_snapshot;
  -- Mark only the revision seen before refresh. A write during refresh stays pending.
  UPDATE analytics_private.collection_refresh_state SET applied_revision = observed_revision WHERE singleton;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION analytics_private.refresh_collection_if_needed() FROM PUBLIC, anon, authenticated;
COMMIT;

-- Separate scheduler step after successful manual smoke using the job owner.
-- SELECT cron.alter_job(job_id, command := 'SELECT analytics_private.refresh_collection_if_needed()');
-- Rollback scheduler command first: REFRESH MATERIALIZED VIEW CONCURRENTLY analytics_private.collection_status_snapshot
