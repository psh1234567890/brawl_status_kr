-- Poll options are immutable after publication. A ballot uses one bit per option.
ALTER TABLE public.community_posts ADD COLUMN poll jsonb
  CHECK (poll IS NULL OR (author_id IS NOT NULL AND jsonb_typeof(poll) = 'object'
    AND jsonb_array_length(poll->'options') BETWEEN 2 AND 6));

CREATE TABLE public.community_ballots (
  post_id uuid NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  choices smallint NOT NULL CHECK (choices BETWEEN 1 AND 63),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX community_ballot_account_idx ON public.community_ballots(user_id);

CREATE TABLE public.community_ratings (
  season integer NOT NULL CHECK (season > 0),
  patch integer NOT NULL CHECK (patch > 0),
  mode_id integer NOT NULL CHECK (mode_id >= 0),
  brawler_id integer NOT NULL CHECK (brawler_id > 0),
  gear_id integer NOT NULL,
  user_id uuid NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  stars smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
  balance smallint,
  CHECK ((gear_id = 0 AND balance IS NOT NULL AND balance BETWEEN -1 AND 1)
      OR (gear_id BETWEEN 62000000 AND 62000018 AND balance IS NULL)),
  PRIMARY KEY (season, patch, mode_id, brawler_id, gear_id, user_id)
);
CREATE INDEX community_rating_account_idx ON public.community_ratings(user_id);

CREATE TABLE public.community_tiers (
  user_id uuid NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  season integer NOT NULL CHECK (season > 0),
  patch integer NOT NULL CHECK (patch > 0),
  mode_id integer NOT NULL CHECK (mode_id >= 0),
  tiers jsonb NOT NULL CHECK (jsonb_typeof(tiers) = 'object'),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  share_id uuid,
  PRIMARY KEY (user_id, season, patch, mode_id)
);
CREATE UNIQUE INDEX community_tier_share_idx ON public.community_tiers(share_id) WHERE share_id IS NOT NULL;

ALTER TABLE public.community_ballots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_tiers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.community_ballots, public.community_ratings, public.community_tiers FROM PUBLIC;
DO $$
DECLARE target_role text;
BEGIN
  FOREACH target_role IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname=target_role) THEN
      EXECUTE format('REVOKE ALL ON public.community_ballots, public.community_ratings, public.community_tiers FROM %I', target_role);
    END IF;
  END LOOP;
  FOREACH target_role IN ARRAY ARRAY['brawl_production_backup','brawl_staging_backup'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname=target_role) THEN
      EXECUTE format('GRANT SELECT ON public.community_ballots, public.community_ratings, public.community_tiers TO %I', target_role);
    END IF;
  END LOOP;
END $$;
