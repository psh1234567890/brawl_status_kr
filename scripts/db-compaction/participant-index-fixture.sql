-- Disposable PostgreSQL only. Deliberately fails if fixture tables already exist.
\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
  IF current_database() <> 'brawloop_index_test' THEN RAISE EXCEPTION 'Wrong fixture database'; END IF;
END $$;
CREATE TABLE public.auth_users (id int PRIMARY KEY, name text);
INSERT INTO public.auth_users SELECT n, 'fixture-'||n FROM generate_series(1,40) n;
CREATE TABLE public.battle_identities (id int PRIMARY KEY, fingerprint text UNIQUE NOT NULL);
INSERT INTO public.battle_identities SELECT n, 'fixture-'||n FROM generate_series(1,122892) n;
CREATE TABLE public.battle_logs (id int PRIMARY KEY, battle_id int REFERENCES public.battle_identities,
  detail jsonb NOT NULL);
INSERT INTO public.battle_logs SELECT n, 1+(n-1)%122892, jsonb_build_object('fixture', n)
  FROM generate_series(1,128770) n;
CREATE TABLE public.battle_team_participants (
  id int PRIMARY KEY, battle_id int NOT NULL REFERENCES public.battle_identities,
  battle_timestamp timestamptz, mode text, map text, team_index int, player_tag text,
  brawler_id int, brawler_name text, result text);
-- Shared timestamps, a small out-of-order component, 110 brawlers and 211 maps.
INSERT INTO public.battle_team_participants
SELECT n, b, timestamptz '2026-01-01' + (b + 3000*sin(b/73.0)) * interval '2 minutes',
  'mode-'||b%25, 'fixture-map-'||b%211, 1+((n-1)%6)/3, 'P'||lpad((n%68000)::text,8,'0'),
  n%110, 'B'||n%110, CASE WHEN (n-1)%6<3 THEN 'victory' ELSE 'defeat' END
FROM (SELECT n, 1+(n-1)/6 AS b FROM generate_series(1,546956) n) s;
CREATE UNIQUE INDEX battle_team_participants_battle_team_player_unique
  ON public.battle_team_participants (battle_id, team_index, player_tag);
CREATE INDEX battle_team_participants_battle_id_idx ON public.battle_team_participants (battle_id);
CREATE INDEX battle_team_participants_timestamp_idx ON public.battle_team_participants (battle_timestamp);
CREATE INDEX battle_team_participants_map_timestamp_idx ON public.battle_team_participants (map,battle_timestamp);
CREATE INDEX battle_team_participants_brawler_timestamp_idx ON public.battle_team_participants (brawler_name,battle_timestamp);
ANALYZE public.battle_team_participants;
COMMIT;
