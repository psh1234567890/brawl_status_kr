-- Optional links on the original post. No legacy rows are inferred or rewritten.
ALTER TABLE public.community_posts
  ADD COLUMN map_topic text CHECK (map_topic IN ('team','guide','opinion')),
  ADD COLUMN brawler_topic text CHECK (brawler_topic IN ('setup','discussion','counter')),
  ADD COLUMN patch_number integer CHECK (patch_number > 0),
  ADD CONSTRAINT community_map_topic_target CHECK (map_topic IS NULL OR (map_id IS NOT NULL AND mode_id IS NOT NULL)),
  ADD CONSTRAINT community_brawler_topic_target CHECK (brawler_topic IS NULL OR cardinality(brawler_ids) BETWEEN 1 AND 6);

CREATE INDEX community_map_topic_idx ON public.community_posts
  (locale, map_id, mode_id, map_topic, created_at DESC, id DESC)
  WHERE status='published' AND map_topic IS NOT NULL;
CREATE INDEX community_brawler_topic_idx ON public.community_posts USING gin (brawler_ids)
  WHERE status='published' AND brawler_topic IS NOT NULL;
