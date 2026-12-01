-- LOCAL REHEARSAL ONLY. Logical rollback; original text formatting is in the dump.
BEGIN;
DO $$ BEGIN
  IF current_database() !~ '_test$' OR inet_server_addr() IS NOT NULL THEN
    RAISE EXCEPTION 'Rollback rehearsal requires an isolated *_test database over a Unix socket';
  END IF;
END $$;
LOCK TABLE public.battle_logs, public.battle_team_participants, public.battle_identities IN ACCESS EXCLUSIVE MODE;
ALTER TABLE public.battle_logs ADD COLUMN battle_fingerprint text, ADD COLUMN battle_detail text;
ALTER TABLE public.battle_team_participants ADD COLUMN battle_fingerprint text;
UPDATE public.battle_logs l SET battle_fingerprint=i.fingerprint, battle_detail=l.battle_detail_json::text
FROM public.battle_identities i WHERE i.id=l.battle_id;
UPDATE public.battle_team_participants p SET battle_fingerprint=i.fingerprint
FROM public.battle_identities i WHERE i.id=p.battle_id;
ALTER TABLE public.battle_logs ALTER COLUMN battle_detail SET NOT NULL, ALTER COLUMN battle_detail_json DROP NOT NULL;
ALTER TABLE public.battle_team_participants ALTER COLUMN battle_fingerprint SET NOT NULL;
DROP MATERIALIZED VIEW analytics_private.collection_status_snapshot;
ALTER TABLE public.battle_logs DROP COLUMN battle_id;
ALTER TABLE public.battle_team_participants DROP COLUMN battle_id;
DROP TABLE public.battle_identities;
CREATE UNIQUE INDEX battle_logs_player_fingerprint_unique ON public.battle_logs(player_tag,battle_fingerprint);
CREATE INDEX battle_logs_battle_fingerprint_idx ON public.battle_logs(battle_fingerprint);
CREATE INDEX battle_logs_battle_detail_json_gin_idx ON public.battle_logs USING gin(battle_detail_json);
CREATE UNIQUE INDEX battle_team_participants_battle_team_player_unique ON public.battle_team_participants(battle_fingerprint,team_index,player_tag);
CREATE INDEX battle_team_participants_fingerprint_idx ON public.battle_team_participants(battle_fingerprint);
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
       (SELECT count(*) FROM (SELECT DISTINCT battle_fingerprint
          FROM public.battle_logs WHERE battle_fingerprint IS NOT NULL) f) AS "uniqueBattles",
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
