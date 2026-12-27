-- Review only. For a previously provisioned writer after 0025 and 0028.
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
      AND relname IN ('community_post_actions','community_blocks','community_notification_reads'))
  THEN RAISE EXCEPTION 'Member schema required'; END IF;
END $preflight$;

GRANT SELECT, INSERT, DELETE ON public.community_post_actions, public.community_blocks TO brawl_netlify_writer;
GRANT SELECT, INSERT ON public.community_notification_reads TO brawl_netlify_writer;
CREATE POLICY netlify_writer_select ON public.community_post_actions FOR SELECT TO brawl_netlify_writer USING (true);
CREATE POLICY netlify_writer_insert ON public.community_post_actions FOR INSERT TO brawl_netlify_writer WITH CHECK (true);
CREATE POLICY netlify_writer_delete ON public.community_post_actions FOR DELETE TO brawl_netlify_writer USING (true);
CREATE POLICY netlify_writer_select ON public.community_blocks FOR SELECT TO brawl_netlify_writer USING (true);
CREATE POLICY netlify_writer_insert ON public.community_blocks FOR INSERT TO brawl_netlify_writer WITH CHECK (true);
CREATE POLICY netlify_writer_delete ON public.community_blocks FOR DELETE TO brawl_netlify_writer USING (true);
CREATE POLICY netlify_writer_select ON public.community_notification_reads FOR SELECT TO brawl_netlify_writer USING (true);
CREATE POLICY netlify_writer_insert ON public.community_notification_reads FOR INSERT TO brawl_netlify_writer WITH CHECK (true);
COMMIT;
