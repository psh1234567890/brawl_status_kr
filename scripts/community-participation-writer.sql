-- Review only. For a previously provisioned writer after 0029.
-- Do not run from builds or on a fresh install that already has these policies.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '25s';

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT FROM pg_roles WHERE rolname='brawl_netlify_writer' AND NOT rolsuper
      AND NOT rolbypassrls AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb
  ) OR NOT EXISTS (
    SELECT FROM pg_policies WHERE schemaname='public' AND tablename='community_posts'
      AND policyname='netlify_writer_insert' AND 'brawl_netlify_writer'=ANY(roles)
  ) THEN RAISE EXCEPTION 'Existing community writer required'; END IF;
  IF 3 <> (SELECT count(*) FROM pg_class
    WHERE relnamespace='public'::regnamespace AND relkind='r' AND relrowsecurity
      AND relname IN ('community_ballots','community_ratings','community_tiers'))
  THEN RAISE EXCEPTION 'Participation schema required'; END IF;
END $preflight$;

GRANT SELECT, INSERT ON public.community_ballots TO brawl_netlify_writer;
GRANT SELECT, INSERT, UPDATE ON public.community_ratings, public.community_tiers TO brawl_netlify_writer;
CREATE POLICY netlify_writer_select ON public.community_ballots FOR SELECT TO brawl_netlify_writer USING (true);
CREATE POLICY netlify_writer_insert ON public.community_ballots FOR INSERT TO brawl_netlify_writer WITH CHECK (true);
CREATE POLICY netlify_writer_select ON public.community_ratings FOR SELECT TO brawl_netlify_writer USING (true);
CREATE POLICY netlify_writer_insert ON public.community_ratings FOR INSERT TO brawl_netlify_writer WITH CHECK (true);
CREATE POLICY netlify_writer_update ON public.community_ratings FOR UPDATE TO brawl_netlify_writer USING (true) WITH CHECK (true);
CREATE POLICY netlify_writer_select ON public.community_tiers FOR SELECT TO brawl_netlify_writer USING (true);
CREATE POLICY netlify_writer_insert ON public.community_tiers FOR INSERT TO brawl_netlify_writer WITH CHECK (true);
CREATE POLICY netlify_writer_update ON public.community_tiers FOR UPDATE TO brawl_netlify_writer USING (true) WITH CHECK (true);
COMMIT;
