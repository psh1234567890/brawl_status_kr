-- No backfill. A recommendation and a private bookmark are independent.
CREATE TABLE public.community_post_actions (
  post_id uuid NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('recommend','bookmark')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, action, user_id)
);
CREATE INDEX community_actions_user_idx ON public.community_post_actions(user_id, action, created_at DESC, post_id DESC);
CREATE INDEX community_recommend_window_idx ON public.community_post_actions(created_at DESC, post_id) WHERE action='recommend';

ALTER TABLE public.community_post_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.community_post_actions FROM PUBLIC;
DO $$
DECLARE target_role text;
BEGIN
  FOREACH target_role IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname=target_role) THEN
      EXECUTE format('REVOKE ALL ON public.community_post_actions FROM %I', target_role);
    END IF;
  END LOOP;
  FOREACH target_role IN ARRAY ARRAY['brawl_production_backup','brawl_staging_backup'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname=target_role) THEN
      EXECUTE format('GRANT SELECT ON public.community_post_actions TO %I', target_role);
    END IF;
  END LOOP;
END $$;

ALTER TABLE public.community_moderation_log
  DROP CONSTRAINT community_moderation_log_decision_check,
  ADD CONSTRAINT community_moderation_log_decision_check CHECK (decision IN ('published','rejected','hidden','pin','unpin'));
