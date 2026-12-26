-- Each member post can hold one immutable numeric snapshot. No external asset,
-- duplicate timestamp or update of existing rows. See communityGameCard.ts.
ALTER TABLE public.community_posts
  ADD COLUMN game_card integer[],
  ADD CONSTRAINT community_game_card_shape CHECK (
    game_card IS NULL OR (
      author_id IS NOT NULL AND array_ndims(game_card)=1 AND array_lower(game_card,1)=1
      AND cardinality(game_card) BETWEEN 2 AND 6 AND game_card[1] IS NOT NULL
      AND cardinality(game_card) = CASE game_card[1]
        WHEN 1 THEN 3 WHEN 2 THEN 6 WHEN 3 THEN 3
        WHEN 4 THEN 2 WHEN 5 THEN 4 WHEN 6 THEN 6 ELSE 0 END
    )
  );
