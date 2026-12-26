-- Additive. Existing member foreign keys, cascades, grants and RLS remain intact.
ALTER TABLE public.community_posts
  ADD COLUMN category text NOT NULL DEFAULT 'free' CHECK (category IN ('free','question','guide','show','team')),
  ADD COLUMN pinned boolean NOT NULL DEFAULT false,
  ADD COLUMN map_id integer CHECK (map_id > 0),
  ADD COLUMN mode_id text CHECK (length(mode_id) BETWEEN 1 AND 64),
  ADD COLUMN brawler_ids integer[] NOT NULL DEFAULT '{}' CHECK (cardinality(brawler_ids) <= 6),
  ADD COLUMN guest_alias text,
  ADD COLUMN guest_hash text,
  ADD COLUMN report_flags smallint NOT NULL DEFAULT 0 CHECK (report_flags BETWEEN 0 AND 15),
  ALTER COLUMN author_id DROP NOT NULL,
  ADD CONSTRAINT community_post_identity CHECK (
    (author_id IS NOT NULL AND guest_alias IS NULL AND guest_hash IS NULL) OR
    (author_id IS NULL AND guest_alias IS NOT NULL AND guest_hash IS NOT NULL
      AND length(guest_alias) BETWEEN 1 AND 28 AND length(guest_hash) BETWEEN 50 AND 180));
ALTER TABLE public.community_comments
  ADD COLUMN reply_to uuid REFERENCES public.community_comments(id) ON DELETE SET NULL,
  ADD COLUMN guest_alias text,
  ADD COLUMN guest_hash text,
  ADD COLUMN report_flags smallint NOT NULL DEFAULT 0 CHECK (report_flags BETWEEN 0 AND 15),
  ALTER COLUMN author_id DROP NOT NULL,
  ADD CONSTRAINT community_comment_identity CHECK (
    (author_id IS NOT NULL AND guest_alias IS NULL AND guest_hash IS NULL) OR
    (author_id IS NULL AND guest_alias IS NOT NULL AND guest_hash IS NOT NULL
      AND length(guest_alias) BETWEEN 1 AND 28 AND length(guest_hash) BETWEEN 50 AND 180));
CREATE INDEX community_pinned_feed_idx ON public.community_posts(locale, pinned DESC, created_at DESC, id DESC) WHERE status='published';
CREATE INDEX community_category_feed_idx ON public.community_posts(locale, category, pinned DESC, created_at DESC, id DESC) WHERE status='published';
CREATE INDEX community_reply_idx ON public.community_comments(reply_to) WHERE reply_to IS NOT NULL;
