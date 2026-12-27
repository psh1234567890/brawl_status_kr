-- Profile creation alone does not constitute acceptance of posting rules.
ALTER TABLE public.community_profiles
  ALTER COLUMN rules_version DROP NOT NULL,
  ALTER COLUMN accepted_at DROP NOT NULL,
  ADD CHECK ((rules_version IS NULL) = (accepted_at IS NULL)),
  ADD COLUMN public_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  ADD COLUMN nickname varchar(24),
  ADD COLUMN bio varchar(160) NOT NULL DEFAULT '',
  ADD COLUMN favorite_brawler_id integer CHECK (favorite_brawler_id > 0),
  ADD COLUMN player_tag varchar(15),
  ADD COLUMN show_avatar boolean NOT NULL DEFAULT false,
  ADD COLUMN show_bio boolean NOT NULL DEFAULT false,
  ADD COLUMN show_brawler boolean NOT NULL DEFAULT false,
  ADD COLUMN show_tag boolean NOT NULL DEFAULT false,
  ADD COLUMN profile_revision integer NOT NULL DEFAULT 0,
  ADD COLUMN reply_since timestamptz DEFAULT '-infinity',
  ADD COLUMN notice_since timestamptz;
CREATE UNIQUE INDEX community_nickname_idx ON public.community_profiles (lower(nickname)) WHERE nickname IS NOT NULL;

ALTER TABLE public.community_images ADD COLUMN is_avatar boolean NOT NULL DEFAULT false,
  ADD CHECK (NOT is_avatar OR (ready AND post_id IS NULL AND comment_id IS NULL
    AND width <= 256 AND height <= 256 AND byte_size <= 262144));
CREATE UNIQUE INDEX community_avatar_idx ON public.community_images (owner_id) WHERE is_avatar;

CREATE TABLE public.community_blocks (
  user_id uuid NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id,blocked_id),
  CHECK (user_id <> blocked_id)
);
CREATE INDEX community_blocked_idx ON public.community_blocks(blocked_id,user_id);

-- Derive events from published content. No copies of bodies or moderation notes.
ALTER TABLE public.community_posts ADD COLUMN pinned_at timestamptz;
CREATE INDEX community_notices_idx ON public.community_posts(locale, pinned_at DESC) WHERE pinned AND status='published';
CREATE TABLE public.community_notification_reads (
  user_id uuid NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  event_id uuid NOT NULL,
  comment_id uuid REFERENCES public.community_comments(id) ON DELETE CASCADE,
  notice_id uuid REFERENCES public.community_posts(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id,event_id),
  CHECK (num_nonnulls(comment_id,notice_id)=1 AND event_id=coalesce(comment_id,notice_id))
);
CREATE INDEX community_read_comment_idx ON public.community_notification_reads(comment_id) WHERE comment_id IS NOT NULL;
CREATE INDEX community_read_notice_idx ON public.community_notification_reads(notice_id) WHERE notice_id IS NOT NULL;

ALTER TABLE public.community_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_notification_reads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.community_blocks, public.community_notification_reads FROM PUBLIC;
DO $$
DECLARE target_role text;
BEGIN
  FOREACH target_role IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname=target_role) THEN
      EXECUTE format('REVOKE ALL ON public.community_blocks, public.community_notification_reads FROM %I', target_role);
    END IF;
  END LOOP;
  FOREACH target_role IN ARRAY ARRAY['brawl_production_backup','brawl_staging_backup'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname=target_role) THEN
      EXECUTE format('GRANT SELECT ON public.community_blocks, public.community_notification_reads TO %I', target_role);
    END IF;
  END LOOP;
END $$;
