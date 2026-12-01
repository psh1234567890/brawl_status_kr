-- Run in a single transaction through the staged compaction operator.
DO $target$
BEGIN
  IF NOT (current_database() ~ '_test$' AND inet_server_addr() IS NULL)
    AND current_setting('brawloop.compaction_phase', true) IS DISTINCT FROM 'normalize-identities'
  THEN
    RAISE EXCEPTION 'Run through the staged compaction operator';
  END IF;
END $target$;

SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '120s';
SET LOCAL search_path = pg_catalog, public;
LOCK TABLE public.battle_logs, public.battle_team_participants IN ACCESS EXCLUSIVE MODE;

CREATE TEMPORARY TABLE battle_compaction_checks ON COMMIT DROP AS
SELECT
  (SELECT count(*) FROM public.battle_logs) AS logs,
  (SELECT count(*) FROM public.battle_team_participants) AS participants,
  (SELECT md5(string_agg(md5(to_jsonb(t)::text), '' ORDER BY id)) FROM public.battle_logs t) AS log_digest,
  (SELECT md5(string_agg(md5(to_jsonb(t)::text), '' ORDER BY id)) FROM public.battle_team_participants t) AS participant_digest;

CREATE TABLE public.battle_identities (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fingerprint text NOT NULL UNIQUE
);
ALTER TABLE public.battle_identities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.battle_identities FROM PUBLIC, anon, authenticated, service_role, brawl_netlify_runtime;
REVOKE ALL ON SEQUENCE public.battle_identities_id_seq FROM PUBLIC, anon, authenticated, service_role, brawl_netlify_runtime;
GRANT SELECT, INSERT ON public.battle_identities TO brawl_netlify_writer;
GRANT USAGE ON SEQUENCE public.battle_identities_id_seq TO brawl_netlify_writer;
CREATE POLICY compact_writer_select ON public.battle_identities FOR SELECT TO brawl_netlify_writer USING (true);
CREATE POLICY compact_writer_insert ON public.battle_identities FOR INSERT TO brawl_netlify_writer WITH CHECK (true);

INSERT INTO public.battle_identities(fingerprint)
SELECT battle_fingerprint FROM public.battle_logs
UNION SELECT battle_fingerprint FROM public.battle_team_participants
ORDER BY battle_fingerprint;

CREATE FUNCTION pg_temp.brawloop_battle_id(text) RETURNS integer
LANGUAGE sql STABLE STRICT
SET search_path = pg_catalog, pg_temp
AS $lookup$
  SELECT id FROM public.battle_identities WHERE fingerprint = $1
$lookup$;

-- The collection snapshot is the sole view that depends on the string key.
-- The other two snapshots depend on columns left in place by both rewrites.
CREATE TEMPORARY TABLE battle_collection_definition ON COMMIT DROP AS
SELECT pg_get_viewdef(c.oid) AS definition, obj_description(c.oid, 'pg_class') AS description,
       pg_get_indexdef('analytics_private.collection_status_snapshot_pk'::regclass) AS indexdef,
       c.relacl, c.relowner, c.reloptions
FROM pg_class c
WHERE c.oid = 'analytics_private.collection_status_snapshot'::regclass AND c.relkind = 'm';

DO $view$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_temp.battle_collection_definition
    WHERE definition ~ '\mbattle_fingerprint\M'
      AND relowner = (SELECT oid FROM pg_roles WHERE rolname = current_user)
      AND reloptions IS NULL
      AND relacl::text[] @> ARRAY[
        current_user || '=arwdDxtm/' || current_user,
        'brawl_netlify_runtime=r/' || current_user,
        'brawl_netlify_writer=r/' || current_user
      ]
      AND cardinality(relacl) = 3
  ) THEN
    RAISE EXCEPTION 'Unexpected collection snapshot definition or grants';
  END IF;
END $view$;

DROP MATERIALIZED VIEW analytics_private.collection_status_snapshot RESTRICT;

ALTER TABLE public.battle_logs
  ALTER COLUMN battle_fingerprint TYPE integer USING pg_temp.brawloop_battle_id(battle_fingerprint),
  ALTER COLUMN battle_fingerprint SET NOT NULL;
ALTER TABLE public.battle_logs RENAME COLUMN battle_fingerprint TO battle_id;
ALTER TABLE public.battle_team_participants
  ALTER COLUMN battle_fingerprint TYPE integer USING pg_temp.brawloop_battle_id(battle_fingerprint);
ALTER TABLE public.battle_team_participants RENAME COLUMN battle_fingerprint TO battle_id;
DROP FUNCTION pg_temp.brawloop_battle_id(text);

ALTER INDEX public.battle_logs_player_fingerprint_unique RENAME TO battle_logs_player_battle_unique;
ALTER INDEX public.battle_logs_battle_fingerprint_idx RENAME TO battle_logs_battle_id_idx;
ALTER INDEX public.battle_team_participants_fingerprint_idx RENAME TO battle_team_participants_battle_id_idx;

ALTER TABLE public.battle_logs ADD CONSTRAINT battle_logs_battle_id_fkey
  FOREIGN KEY (battle_id) REFERENCES public.battle_identities(id);
ALTER TABLE public.battle_team_participants ADD CONSTRAINT battle_team_participants_battle_id_fkey
  FOREIGN KEY (battle_id) REFERENCES public.battle_identities(id);

DO $check$
DECLARE
  expected record;
  restored_logs bigint;
  restored_participants bigint;
  log_digest text;
  participant_digest text;
BEGIN
  SELECT * INTO STRICT expected FROM pg_temp.battle_compaction_checks;
  SELECT count(*), md5(string_agg(md5(((to_jsonb(t) - 'battle_id') ||
      jsonb_build_object('battle_fingerprint', i.fingerprint))::text), '' ORDER BY t.id))
    INTO restored_logs, log_digest
  FROM public.battle_logs t JOIN public.battle_identities i ON t.battle_id = i.id;
  SELECT count(*), md5(string_agg(md5(((to_jsonb(t) - 'battle_id') ||
      jsonb_build_object('battle_fingerprint', i.fingerprint))::text), '' ORDER BY t.id))
    INTO restored_participants, participant_digest
  FROM public.battle_team_participants t JOIN public.battle_identities i ON t.battle_id = i.id;
  IF restored_logs IS DISTINCT FROM expected.logs OR log_digest IS DISTINCT FROM expected.log_digest
    OR restored_participants IS DISTINCT FROM expected.participants OR participant_digest IS DISTINCT FROM expected.participant_digest
  THEN
    RAISE EXCEPTION 'Logical battle data changed during compaction';
  END IF;
END $check$;

DO $view$
DECLARE
  snapshot record;
BEGIN
  SELECT * INTO STRICT snapshot FROM pg_temp.battle_collection_definition;
  EXECUTE 'CREATE MATERIALIZED VIEW analytics_private.collection_status_snapshot AS ' ||
    regexp_replace(snapshot.definition, '\mbattle_fingerprint\M', 'battle_id', 'g');
  EXECUTE snapshot.indexdef;
  EXECUTE format('COMMENT ON MATERIALIZED VIEW analytics_private.collection_status_snapshot IS %L', snapshot.description);
END $view$;

REVOKE ALL ON analytics_private.collection_status_snapshot FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON analytics_private.collection_status_snapshot TO brawl_netlify_runtime, brawl_netlify_writer;
