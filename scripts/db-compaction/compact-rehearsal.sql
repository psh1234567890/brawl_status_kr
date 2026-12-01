-- LOCAL REHEARSAL ONLY. Never run in production or from a deployment.
BEGIN;
DO $$ BEGIN
  IF current_database() !~ '_test$' OR inet_server_addr() IS NOT NULL THEN
    RAISE EXCEPTION 'Compaction rehearsal requires an isolated *_test database over a Unix socket';
  END IF;
END $$;
LOCK TABLE public.battle_logs, public.battle_team_participants IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.battle_logs
    WHERE battle_fingerprint IS NULL OR battle_detail_json IS NULL
      OR CASE WHEN pg_input_is_valid(battle_detail,'jsonb')
         THEN battle_detail::jsonb IS DISTINCT FROM battle_detail_json ELSE true END)
  THEN RAISE EXCEPTION 'Lossless JSON/fingerprint preflight failed'; END IF;
END $$;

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
UNION SELECT battle_fingerprint FROM public.battle_team_participants;

ALTER TABLE public.battle_logs ADD COLUMN battle_id integer;
ALTER TABLE public.battle_team_participants ADD COLUMN battle_id integer;
UPDATE public.battle_logs l SET battle_id=i.id FROM public.battle_identities i WHERE i.fingerprint=l.battle_fingerprint;
UPDATE public.battle_team_participants p SET battle_id=i.id FROM public.battle_identities i WHERE i.fingerprint=p.battle_fingerprint;
ALTER TABLE public.battle_logs ALTER COLUMN battle_id SET NOT NULL, ALTER COLUMN battle_detail_json SET NOT NULL;
ALTER TABLE public.battle_team_participants ALTER COLUMN battle_id SET NOT NULL;
ALTER TABLE public.battle_logs ADD FOREIGN KEY(battle_id) REFERENCES public.battle_identities(id);
ALTER TABLE public.battle_team_participants ADD FOREIGN KEY(battle_id) REFERENCES public.battle_identities(id);

-- No CASCADE: unexpected dependents must abort the transaction.
DROP MATERIALIZED VIEW analytics_private.collection_status_snapshot;
ALTER TABLE public.battle_logs DROP COLUMN battle_detail, DROP COLUMN battle_fingerprint;
ALTER TABLE public.battle_team_participants DROP COLUMN battle_fingerprint;
DROP INDEX IF EXISTS public.battle_logs_battle_detail_json_gin_idx;
CREATE UNIQUE INDEX battle_logs_player_battle_unique ON public.battle_logs(player_tag,battle_id);
CREATE INDEX battle_logs_battle_id_idx ON public.battle_logs(battle_id);
CREATE UNIQUE INDEX battle_team_participants_battle_team_player_unique ON public.battle_team_participants(battle_id,team_index,player_tag);
CREATE INDEX battle_team_participants_battle_id_idx ON public.battle_team_participants(battle_id);
CREATE MATERIALIZED VIEW analytics_private.collection_status_snapshot AS
WITH map_totals AS MATERIALIZED (
  SELECT map AS name, count(*) AS plays FROM public.battle_logs GROUP BY map
), brawler_totals AS MATERIALIZED (
  SELECT brawler_name AS name, count(*) AS plays
    FROM public.battle_logs
   WHERE brawler_name <> 'Unknown'
   GROUP BY brawler_name
)
SELECT 1::int AS snapshot_id,
       (SELECT coalesce(sum(plays), 0) FROM map_totals) AS "totalBattles",
       (SELECT count(*) FROM (SELECT DISTINCT battle_id
          FROM public.battle_logs WHERE battle_id IS NOT NULL) f) AS "uniqueBattles",
       (SELECT count(*) FROM (SELECT DISTINCT player_tag
          FROM public.battle_logs WHERE player_tag IS NOT NULL) p) AS players,
       (SELECT count(*) FROM map_totals WHERE name IS NOT NULL) AS maps,
       (SELECT count(*) FROM brawler_totals WHERE name IS NOT NULL) AS brawlers,
       (SELECT max(battle_timestamp)::text FROM public.battle_logs) AS "latestBattle",
       coalesce((SELECT jsonb_agg(m ORDER BY plays DESC, name ASC)
         FROM (SELECT name, plays FROM map_totals
               ORDER BY plays DESC, name ASC LIMIT 10) m), '[]'::jsonb) AS "popularMaps",
       coalesce((SELECT jsonb_agg(b ORDER BY plays DESC, name ASC)
         FROM (SELECT name, plays FROM brawler_totals
               ORDER BY plays DESC, name ASC LIMIT 10) b), '[]'::jsonb) AS "popularBrawlers",
       now() AS refreshed_at;

CREATE UNIQUE INDEX collection_status_snapshot_pk
    ON analytics_private.collection_status_snapshot (snapshot_id);


REVOKE ALL ON analytics_private.collection_status_snapshot FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON analytics_private.collection_status_snapshot TO brawl_netlify_runtime, brawl_netlify_writer;
COMMENT ON MATERIALIZED VIEW analytics_private.collection_status_snapshot IS 'Snapshot of public battle totals and rankings; refreshed every 15 minutes.';

COMMIT;
VACUUM FULL ANALYZE public.battle_logs;
VACUUM FULL ANALYZE public.battle_team_participants;
VACUUM FULL ANALYZE public.battle_identities;
