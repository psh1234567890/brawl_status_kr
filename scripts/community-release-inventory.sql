-- Operator-only aggregate comparison. Run in an explicit READ ONLY, REPEATABLE READ
-- transaction under a verified role with full visibility, before and after upgrade.
-- SET LOCAL row_security = off makes partial RLS results fail instead of undercounting.
-- Compare at a quiet write boundary. This checks row counts, not an archive or content digest.
SELECT
  (SELECT count(*) FROM public.battle_logs) AS battles,
  (SELECT count(*) FROM public.battle_team_participants) AS participants,
  (SELECT count(*) FROM public.auth_users) AS users,
  (SELECT count(*) FROM public.auth_accounts) AS linked_accounts,
  (SELECT count(*) FROM public.minigame_personal_bests) AS personal_bests,
  (SELECT count(*) FROM public.competitive_results) AS results,
  (SELECT count(*) FROM public.community_profiles) AS profiles,
  (SELECT count(*) FROM public.community_posts) AS posts,
  (SELECT count(*) FROM public.community_comments) AS comments,
  (SELECT count(*) FROM public.community_moderation_log) AS reviews,
  (SELECT count(*) FROM public.community_image_objects) AS objects,
  (SELECT count(*) FROM public.community_images) AS images,
  (SELECT count(*) FROM public.community_images WHERE ready) AS ready_images,
  (SELECT count(*) FROM public.community_images WHERE post_id IS NOT NULL OR comment_id IS NOT NULL) AS attached,
  (SELECT count(*) FROM public.community_images i WHERE NOT EXISTS
    (SELECT FROM public.community_image_objects o WHERE i.object_path=o.object_path)) AS missing_metadata,
  (SELECT count(*) FROM account_safety.deletion_ledger) AS deletion_records;
